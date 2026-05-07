#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const cwd = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const children = [];

function log(message) {
  process.stdout.write(`${message}\n`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

function start(command, args, env) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const output = [];
  child.stdout.on("data", (chunk) => output.push(String(chunk)));
  child.stderr.on("data", (chunk) => output.push(String(chunk)));
  children.push({ child, output });
  child.on("exit", (code, signal) => {
    if (code && code !== 0) {
      output.push(`process exited with code ${code}${signal ? ` signal ${signal}` : ""}\n`);
    }
  });
  return child;
}

async function waitForJson(url, timeoutMs = 20000) {
  const startedAt = Date.now();
  let lastError = "";
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return response.json();
      }
      lastError = `${response.status} ${response.statusText}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

async function waitForHttp(url, timeoutMs = 20000) {
  const startedAt = Date.now();
  let lastError = "";
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
      lastError = `${response.status} ${response.statusText}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

async function launchBrowser() {
  const preferredChannel = process.env.PLAYWRIGHT_CHROME_CHANNEL ?? "chrome";
  try {
    return await chromium.launch({ channel: preferredChannel, headless: true });
  } catch {
    try {
      return await chromium.launch({ headless: true });
    } catch (error) {
      throw new Error(
        `Could not launch a Playwright browser. Install Chrome or run "npx playwright install chromium". ${error instanceof Error ? error.message : ""}`
      );
    }
  }
}

async function buildFixture() {
  const root = await mkdtemp(path.join(tmpdir(), "agent-command-smoke-"));
  await mkdir(path.join(root, "sample-game", "src"), { recursive: true });
  await mkdir(path.join(root, "docs-tool"), { recursive: true });
  await writeFile(
    path.join(root, "sample-game", "package.json"),
    `${JSON.stringify({ scripts: { dev: "vite", test: "vitest run" }, dependencies: { phaser: "^3.90.0" } }, null, 2)}\n`
  );
  await writeFile(path.join(root, "sample-game", "README.md"), "# Sample Game\n\nBrowser smoke test fixture.\n");
  await writeFile(path.join(root, "sample-game", "src", "index.ts"), "export const hello = 'stars';\n");
  await writeFile(path.join(root, "docs-tool", "README.md"), "# Docs Tool\n\nSmall docs fixture.\n");
  return root;
}

async function main() {
  const servicePort = process.env.AGENT_COMMAND_SMOKE_SERVICE_PORT ?? String(await freePort());
  const clientPort = process.env.AGENT_COMMAND_SMOKE_CLIENT_PORT ?? String(await freePort());
  const serviceUrl = `http://127.0.0.1:${servicePort}`;
  const clientUrl = `http://127.0.0.1:${clientPort}`;
  const fixtureRoot = await buildFixture();

  start("npm", ["run", "dev:service"], {
    AGENT_COMMAND_SERVICE_PORT: servicePort,
    AGENT_COMMAND_PROVIDER: "fake",
    AGENT_COMMAND_FAKE_DELAY_MS: "250"
  });
  start("npm", ["run", "dev:client"], {
    AGENT_COMMAND_SERVICE_PORT: servicePort,
    AGENT_COMMAND_CLIENT_PORT: clientPort
  });

  let browser;
  try {
    await waitForJson(`${serviceUrl}/api/projects`);
    await waitForHttp(clientUrl);

    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    await page.goto(clientUrl, { waitUntil: "domcontentloaded" });
    await page.request.post(`${clientUrl}/api/dev/reset`);
    await page.reload({ waitUntil: "domcontentloaded" });

    await page.locator('button[data-tab="setup"]').click();
    await page.locator("#workspace-import-input").fill(fixtureRoot);
    await page.getByRole("button", { name: "Preview Folder" }).click();
    await expectText(page.locator("#import-result"), "sectors found");
    await expectText(page.locator("#import-result"), "Add These Sectors");
    await page.getByRole("button", { name: "Add These Sectors" }).click();
    await expectText(page.locator("#import-result"), "new sectors added");
    await expectText(page.locator("#sector-title"), "sample game");

    await page.locator('button[data-tab="chat"]').click();
    await page.locator("#chat-input").fill("Scout this imported project and tell me the riskiest next task");
    await page.getByRole("button", { name: "Send" }).click();
    await expectText(page.locator("#comms-confirmation"), "Confirm Scout Mission");
    const before = await page.request.get(`${clientUrl}/api/agents`).then((response) => response.json());
    assert(before.agents.length === 0, "Comms queued work before confirmation.");

    await page.locator("[data-route-goal]").fill("Build a tiny smoke-test upgrade and include review evidence");
    await page.locator("[data-route-role]").selectOption("builder");
    await page.locator("[data-route-auto]").setChecked(false);
    await page.getByRole("button", { name: "Queue Mission" }).click();
    await expectText(page.locator("#roster-list"), "needs review", 15000);

    const after = await page.request.get(`${clientUrl}/api/agents`).then((response) => response.json());
    assert(after.agents.length >= 1, "No agent spawned after confirmation.");
    assert(after.missions.length >= 1, "No mission created after confirmation.");
    assert(after.reviews.length >= 1, "No review bundle created after confirmation.");

    await page.locator('button[data-tab="roster"]').click();
    await page.locator("#roster-list [data-agent-id]").first().click();
    await expectText(page.locator("#tab-selected"), "Mission Contract");
    await expectText(page.locator("#tab-selected"), "Review Bundle");
    await expectText(page.locator("#tab-selected"), "Snap to Unit");

    await page.locator('button[data-tab="reviews"]').click();
    await expectText(page.locator("#tab-reviews"), "WORKER");
    await expectText(page.locator("#tab-reviews"), "TARGET");
    await expectText(page.locator("#tab-reviews"), "COMMANDS");

    await page.setViewportSize({ width: 900, height: 760 });
    await page.locator('button[data-tab="roster"]').click();
    await page.waitForTimeout(250);

    for (const selector of [".top-hud", ".side-panel", ".command-deck"]) {
      const box = await page.locator(selector).boundingBox();
      assert(box, `${selector} is not visible.`);
      assert(box.x >= -1 && box.y >= -1, `${selector} is clipped above or left of the viewport.`);
      assert(box.x + box.width <= 901, `${selector} overflows the 900px viewport.`);
      assert(box.y + box.height <= 761, `${selector} overflows the 760px viewport.`);
    }

    assert(consoleErrors.length === 0, `Browser console errors:\n${consoleErrors.join("\n")}`);
    log("Browser smoke test passed.");
  } finally {
    if (browser) {
      await browser.close();
    }
    for (const { child } of children.reverse()) {
      if (!child.killed) {
        child.kill("SIGTERM");
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  }
}

async function expectText(locator, text, timeoutMs = 7000) {
  const startedAt = Date.now();
  let last = "";
  while (Date.now() - startedAt < timeoutMs) {
    const count = await locator.count();
    if (count > 0) {
      last = await locator.innerText({ timeout: 1000 });
      if (last.toLowerCase().includes(text.toLowerCase())) {
        return;
      }
    }
    await delay(150);
  }
  throw new Error(`Expected text "${text}". Last text was:\n${last}`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  for (const { output } of children) {
    if (output.length) {
      process.stderr.write(`\n--- child output ---\n${output.join("").slice(-4000)}\n`);
    }
  }
  process.exit(1);
});
