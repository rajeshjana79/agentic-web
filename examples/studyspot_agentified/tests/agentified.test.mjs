import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const NETWORK_NAME = "northstar_campus";
const BASE = "http://127.0.0.1:8086";
const PAGE_HTML = await readFile(new URL("../index.html", import.meta.url), "utf8");

globalThis.document = StubDocument.fromHtml(PAGE_HTML, `${BASE}/`);
const { App } = await import("../script.js");
const { registerActions } = await import("../site-actions.js");
const { AssistantMount } = await import("../site.js");
App.fixedToday = "2026-10-03";

function resetPage() {
  globalThis.document = StubDocument.fromHtml(PAGE_HTML, `${BASE}/`);
  App.page = new App();
  App.page.start();
  return globalThis.document;
}

async function loadNetwork() {
  const config = JSON.parse(await readFile(new URL("../northstar_campus.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  return { config, manifest, network: new AgentNetwork(config, NETWORK_NAME) };
}

async function makeRegistry() {
  const registry = new ActionRegistry();
  await registerActions({
    register: registry.register.bind(registry, { base: BASE, network: NETWORK_NAME }),
  });
  return registry;
}

function makeContext(loaded, registry, model, confirmWebsiteActions) {
  return {
    network: loaded.network,
    manifest: loaded.manifest,
    actions: registry,
    baseOrigin: BASE,
    displayOrigin: new URL(BASE).host,
    trace: new TraceBus(),
    isTop: true,
    frontMan: loaded.network.findFrontMan(),
    history: [],
    llm: model,
    confirmWebsiteActions,
  };
}

async function actionTool(loaded, registry, name, confirmWebsiteActions, agentName = loaded.network.findFrontMan()) {
  const context = makeContext(loaded, registry, new ScriptedModel([]), confirmWebsiteActions);
  const spec = loaded.network.getAgentSpec(agentName);
  const table = await buildToolTable(context, spec, [], null);
  return { context, entry: table.toolByName.get(`website_${name}`) };
}

async function readState(registry) {
  const entry = registry.catalog({ base: BASE, network: NETWORK_NAME })
    .find((action) => action.name === "get_site_state");
  const plan = registry.prepare({
    kind: "action",
    action: entry.ref,
    arguments: {},
  });
  const receipts = await registry.execute(plan, async () => true, "test-read");
  return receipts[0].result;
}

function select(spaceId = "team-room", slotId = "afternoon") {
  const result = App.page.updateSelection({ spaceId, slotId });
  assert.equal(result.ok, true, result.reason);
  return result;
}

function bookingArguments(state, spaceId = "team-room", slotId = "afternoon") {
  return { spaceId, slotId, expectedVersion: state.version };
}

test("published network and action manifest are valid and explicit", async () => {
  resetPage();
  const loaded = await loadNetwork();
  assert.deepEqual(validateNetwork(loaded.network).errors, []);
  assert.equal(loaded.network.findFrontMan(), "studyspot_guide");
  assert.ok(loaded.network.getAgentSpec("studyspot_booking_agent"));
  assert.deepEqual(loaded.manifest.actions.agentTools, [
    "get_site_state",
    "update_selection",
    "confirm_booking",
  ]);
  for (const name of ["studyspot_guide", "studyspot_booking_agent"]) {
    const agent = loaded.network.getAgentSpec(name);
    assert.deepEqual(agent.allow.sly_data, []);
    assert.deepEqual(agent.allow.to_downstream.sly_data, []);
    assert.deepEqual(agent.allow.to_upstream.sly_data, []);
    assert.deepEqual(agent.allow.from_downstream.sly_data, []);
  }

  const registry = await makeRegistry();
  const effects = new Map(registry.catalog({ base: BASE, network: NETWORK_NAME })
    .map((entry) => [entry.name, entry.effect]));
  assert.equal(effects.get("get_site_state"), "read");
  assert.equal(effects.get("update_selection"), "write");
  assert.equal(effects.get("confirm_booking"), "irreversible");
});

test("the front agent reads the live page state through its grounded tool", async (t) => {
  resetPage();
  const loaded = await loadNetwork();
  const registry = await makeRegistry();
  const model = new ScriptedModel([
    { tool: "website_get_site_state", arguments: {} },
    { text: "The quiet nook and team room have study blocks available today." },
  ]);
  const context = makeContext(loaded, registry, model, async () => true);
  const result = await runAgent(context, context.frontMan, "Which spaces are available today?", null, []);
  assert.ok(model.toolNames(0).includes("website_get_site_state"));
  const receipt = model.toolResults(1)[0];
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.date, "2026-10-03");
  assert.equal(receipt.result.spaces.length, 3);
  assert.equal(receipt.result.spaces[0].slots.length, 3);
  assert.match(result.text, /available today/);
  t.diagnostic("The read-only action ran through the actual runtime and the scripted model.");
});

test("the front agent delegates a requested reservation to its permission-limited specialist", async () => {
  resetPage();
  const loaded = await loadNetwork();
  const registry = await makeRegistry();
  const model = new ScriptedModel([
    {
      tool: "studyspot_booking_agent",
      arguments: { request: "The visitor explicitly asked to reserve team-room in the afternoon." },
    },
    { tool: "website_get_site_state", arguments: {} },
    {
      tool: "website_update_selection",
      arguments: { spaceId: "team-room", slotId: "afternoon" },
    },
    { tool: "website_get_site_state", arguments: {} },
    {
      tool: "website_confirm_booking",
      arguments: { spaceId: "team-room", slotId: "afternoon", expectedVersion: 1 },
    },
    { text: "Demo reservation NS-0001 was saved after confirmation." },
    { text: "The Team Room is reserved for the afternoon in this browser demo." },
  ]);
  const context = makeContext(loaded, registry, model, async () => true);
  const result = await runAgent(context, context.frontMan, "Reserve the Team Room for the afternoon.", null, []);
  assert.ok(model.toolNames(0).includes("studyspot_booking_agent"));
  assert.ok(model.toolNames(1).includes("website_get_site_state"));
  assert.ok(model.toolNames(2).includes("website_update_selection"));
  assert.ok(model.toolNames(3).includes("website_get_site_state"));
  assert.ok(model.toolNames(4).includes("website_confirm_booking"));
  assert.match(result.text, /reserved for the afternoon/);
  assert.equal(App.page.getState().latestReservation.code, "NS-0001");
});

test("selection is a reversible write and rejects unavailable IDs without changing state", async () => {
  resetPage();
  const loaded = await loadNetwork();
  const registry = await makeRegistry();
  const { context, entry } = await actionTool(loaded, registry, "update_selection", async () => true);
  const before = await readState(registry);
  const receipt = await dispatchToolCall(context, entry, {
    spaceId: "team-room",
    slotId: "afternoon",
  }, null, []);
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.selection.spaceId, "team-room");
  assert.equal(receipt.result.selection.slotId, "afternoon");
  assert.equal(receipt.result.version, before.version + 1);
  assert.equal(document.getElementById("selection-summary").textContent, "The Team Room · 1:00 PM – 3:00 PM · Saturday, October 3, 2026");

  const after = await readState(registry);
  await assert.rejects(dispatchToolCall(context, entry, {
    spaceId: "not-a-space",
    slotId: "afternoon",
  }, null, []), /Invalid arguments/);
  assert.deepEqual(await readState(registry), after);
});

test("an irreversible reservation stays hidden without confirmation and decline changes nothing", async () => {
  resetPage();
  select();
  const loaded = await loadNetwork();
  const registry = await makeRegistry();
  const unconfirmed = await actionTool(loaded, registry, "confirm_booking", undefined, "studyspot_booking_agent");
  assert.equal(unconfirmed.entry, undefined);

  const doc = globalThis.document;
  doc.provide("#ns-input", [new StubElement("textarea")]);
  const { context, entry } = await actionTool(loaded, registry, "confirm_booking", AssistantMount.review, "studyspot_booking_agent");
  const before = await readState(registry);
  const args = bookingArguments(before);
  const pending = dispatchToolCall(context, entry, args, null, []);
  const dialog = doc.body.children.at(-1);
  assert.equal(dialog.open, true);
  assert.equal(dialog.children[0].textContent, AssistantMount.DIALOGS.confirm_booking.title);
  const decline = dialog.querySelectorAll("button")
    .find((button) => button.textContent === "Keep it unreserved");
  assert.ok(decline);
  decline.dispatch("click");

  const receipt = await pending;
  assert.equal(receipt.status, "cancelled");
  assert.deepEqual(await readState(registry), before);
  assert.equal(doc.getElementById("reservation-receipt").hidden, true);
});

test("approved reservation shows exact details and updates only this tab's demo state", async () => {
  resetPage();
  select("maker-lab", "morning");
  const loaded = await loadNetwork();
  const registry = await makeRegistry();
  const doc = globalThis.document;
  doc.provide("#ns-input", [new StubElement("textarea")]);
  const { context, entry } = await actionTool(loaded, registry, "confirm_booking", AssistantMount.review, "studyspot_booking_agent");
  const before = await readState(registry);
  const args = bookingArguments(before, "maker-lab", "morning");
  const details = AssistantMount.dialogContent({
    action: "confirm_booking",
    origin: BASE,
    effect: "irreversible",
    arguments: args,
  });
  assert.equal(details.refusal, undefined);
  assert.equal(details.details["Study space"], "The Maker Lab");
  assert.equal(details.details.Time, "9:00 AM – 11:00 AM on Saturday, October 3, 2026");
  assert.match(details.details.Type, /Demo only/);

  const pending = dispatchToolCall(context, entry, args, null, []);
  const dialog = doc.body.children.at(-1);
  const confirm = dialog.querySelectorAll("button")
    .find((button) => button.textContent === "Save demo reservation");
  assert.ok(confirm);
  confirm.dispatch("click");
  const receipt = await pending;
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.reservation.code, "NS-0001");
  const after = await readState(registry);
  assert.equal(after.latestReservation.spaceId, "maker-lab");
  assert.equal(after.latestReservation.slotId, "morning");
  assert.equal(after.version, before.version + 1);
  assert.equal(after.spaces.find((space) => space.id === "maker-lab").slots[0].available, false);
  assert.equal(doc.getElementById("receipt-code").textContent, "NS-0001");
  assert.match(doc.getElementById("availability-summary").textContent, /^8 of 9 sample blocks available/);
  assert.equal(JSON.stringify(after).includes("studentId"), false);
});

test("stale versions and mismatched selections refuse before a dialog opens", async () => {
  resetPage();
  select();
  const loaded = await loadNetwork();
  const registry = await makeRegistry();
  const { context, entry } = await actionTool(loaded, registry, "confirm_booking", AssistantMount.review, "studyspot_booking_agent");
  const before = await readState(registry);
  const cases = [
    { ...bookingArguments(before), expectedVersion: before.version + 1 },
    { ...bookingArguments(before), expectedVersion: before.version - 1 },
    { ...bookingArguments(before), slotId: "morning" },
  ];

  for (const args of cases) {
    const content = AssistantMount.dialogContent({
      action: "confirm_booking",
      origin: BASE,
      effect: "irreversible",
      arguments: args,
    });
    assert.ok(content.refusal);
    const dialogsBefore = document.body.children.length;
    const pending = dispatchToolCall(context, entry, args, null, []);
    assert.equal(document.body.children.length, dialogsBefore);
    await assert.rejects(pending, { message: content.refusal });
    assert.deepEqual(await readState(registry), before);
  }
});

test("the manual reservation review shows exact demo details and decline changes nothing", () => {
  const doc = resetPage();
  select("quiet-nook", "evening");
  doc.getElementById("reserve-button").dispatch("click");
  const dialog = doc.body.children.at(-1);
  assert.equal(dialog.tag, "dialog");
  assert.equal(dialog.open, true);
  assert.deepEqual(dialog.querySelectorAll("dd").map((item) => item.textContent), [
    "The Quiet Nook",
    "Saturday, October 3, 2026",
    "4:00 PM – 6:00 PM",
    "2 people",
  ]);
  assert.match(dialog.children.find((child) => child.className === "review-demo-note").textContent, /does not contact the campus or reserve a real room/);
  dialog.querySelectorAll("button")
    .find((button) => button.textContent === "Keep it unreserved")
    .dispatch("click");
  assert.equal(dialog.open, false);
  assert.equal(dialog.removed, true);
  assert.equal(App.page.getState().latestReservation, null);
  assert.equal(App.page.getState().spaces[0].slots[2].available, true);
});

test("the manual reservation rechecks the selected slot before saving", () => {
  const doc = resetPage();
  select("quiet-nook", "evening");
  doc.getElementById("reserve-button").dispatch("click");
  const dialog = doc.body.children.at(-1);
  select("maker-lab", "morning");
  dialog.querySelectorAll("button")
    .find((button) => button.textContent === "Save demo reservation")
    .dispatch("click");
  assert.equal(dialog.open, false);
  assert.equal(App.page.getState().latestReservation, null);
  assert.equal(App.page.getState().spaces[0].slots[2].available, true);
  assert.match(doc.getElementById("booking-status").textContent, /page changed since the schedule was read/);
});

test("the manual reservation commits only after the visitor confirms", () => {
  const doc = resetPage();
  select("quiet-nook", "evening");
  doc.getElementById("reserve-button").dispatch("click");
  const dialog = doc.body.children.at(-1);
  dialog.querySelectorAll("button")
    .find((button) => button.textContent === "Save demo reservation")
    .dispatch("click");
  const state = App.page.getState();
  assert.equal(dialog.open, false);
  assert.equal(state.latestReservation.code, "NS-0001");
  assert.equal(state.latestReservation.spaceId, "quiet-nook");
  assert.equal(state.latestReservation.slotId, "evening");
  assert.equal(state.spaces[0].slots[2].available, false);
  assert.equal(doc.getElementById("receipt-code").textContent, "NS-0001");
});
