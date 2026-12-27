import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_site_state",
      description: "Read the demo study spaces, today's date, the available sample time blocks, the current selection and its version, the latest demo reservation, and the site limits. Call before answering about availability and again in each turn that needs current availability.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    });

    actions.register({
      name: "update_selection",
      description: "Call when the visitor asks to select or change a study space and time, or to stage the exact available space and time they explicitly asked to reserve. Sets a reversible draft selection on the page; it does not reserve anything. Use ids from website_get_site_state. Returns the updated state and version, or ok false with a reason without changing anything.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["spaceId", "slotId"],
        properties: {
          spaceId: {
            type: "string",
            enum: App.page.spaceIds(),
            description: "Study-space id from website_get_site_state.",
          },
          slotId: {
            type: "string",
            enum: App.page.slotIds(),
            description: "Available time-block id from website_get_site_state.",
          },
        },
      },
      execute: (args) => App.page.updateSelection(args),
    });

    actions.register({
      name: "confirm_booking",
      description: "Make a demo reservation for the selected available space and time. Call only after the visitor explicitly asks to reserve that exact slot. In the same turn, first call website_get_site_state and use its current version; if the desired slot is not selected, select it in an earlier tool round and read the state again. The browser asks the visitor to confirm before anything changes. No real campus room is reserved. Returns a demo confirmation or ok false with a reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["spaceId", "slotId", "expectedVersion"],
        properties: {
          spaceId: {
            type: "string",
            enum: App.page.spaceIds(),
            description: "The selected study-space id from the latest website_get_site_state result.",
          },
          slotId: {
            type: "string",
            enum: App.page.slotIds(),
            description: "The selected available time-block id from the latest website_get_site_state result.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "The current version from website_get_site_state in this same turn.",
          },
        },
      },
      execute: (args) => App.page.confirmBooking(args),
    });
  }
}

export const registerActions = SiteActions.registerActions;
