export class App {
  static SPACES = [
    {
      id: "quiet-nook",
      name: "The Quiet Nook",
      kind: "Solo focus",
      capacity: 2,
      description: "A calm corner for reading, revision, and getting into the zone.",
      features: ["Quiet zone", "Desk lamps", "Power outlets"],
      icon: "Q",
    },
    {
      id: "team-room",
      name: "The Team Room",
      kind: "Group study",
      capacity: 6,
      description: "Bring your project crew together around one big shared table.",
      features: ["Whiteboard", "Group table", "Screen"],
      icon: "T",
    },
    {
      id: "maker-lab",
      name: "The Maker Lab",
      kind: "Build & create",
      capacity: 4,
      description: "A flexible workbench for prototypes, models, and hands-on projects.",
      features: ["Workbenches", "Tool kits", "Wash-up sink"],
      icon: "M",
    },
  ];

  static SLOTS = [
    { id: "morning", label: "9:00 AM – 11:00 AM" },
    { id: "afternoon", label: "1:00 PM – 3:00 PM" },
    { id: "evening", label: "4:00 PM – 6:00 PM" },
  ];

  static FACTS = {
    demo: "Same-day demo availability only. A reservation is stored in this browser tab; no real campus room is reserved.",
    reservation: "All spaces are free in this demo. Refreshing this page clears demo reservations.",
    policy: "Choose one of the listed two-hour blocks for today. The demo does not check student identity, accessibility arrangements, or live campus availability.",
  };

  static page = null;
  static fixedToday = null;

  constructor() {
    this.reserved = new Set();
    this.selection = null;
    this.version = 0;
    this.latestReservation = null;
    this.nextReservationNumber = 1;
    this.spaceList = document.querySelector("#spaces-list");
    this.availabilitySummary = document.querySelector("#availability-summary");
    this.dateLabel = document.querySelector("#today-label");
    this.demoNote = document.querySelector("#demo-note");
    this.reservationNote = document.querySelector("#reservation-note");
    this.selectionSummary = document.querySelector("#selection-summary");
    this.selectionStatus = document.querySelector("#selection-status");
    this.bookingStatus = document.querySelector("#booking-status");
    this.reserveButton = document.querySelector("#reserve-button");
    this.receipt = document.querySelector("#reservation-receipt");
    this.receiptSummary = document.querySelector("#receipt-summary");
    this.receiptCode = document.querySelector("#receipt-code");
  }

  static today() {
    if (App.fixedToday !== null) {
      return App.fixedToday;
    }
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  static todayLabel() {
    const date = new Date(`${App.today()}T12:00:00`);
    return new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(date);
  }

  static refusal(reason, field) {
    return { ok: false, reason, field };
  }

  static spaceById(id) {
    return App.SPACES.find((space) => space.id === id) || null;
  }

  static slotById(id) {
    return App.SLOTS.find((slot) => slot.id === id) || null;
  }

  static reservationKey(spaceId, slotId) {
    return `${spaceId}:${slotId}`;
  }

  static element(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) {
      element.textContent = text;
    }
    if (className) {
      element.className = className;
    }
    return element;
  }

  start() {
    this.demoNote.textContent = App.FACTS.demo;
    this.reservationNote.textContent = App.FACTS.reservation;
    this.dateLabel.textContent = App.todayLabel();
    this.reserveButton.addEventListener("click", this.onReserve.bind(this));
    this.renderSpaces();
    this.renderSelection();
  }

  spaceIds() {
    return App.SPACES.map((space) => space.id);
  }

  slotIds() {
    return App.SLOTS.map((slot) => slot.id);
  }

  getState() {
    const spaces = App.SPACES.map((space) => ({
      ...space,
      slots: App.SLOTS.map((slot) => ({
        ...slot,
        available: !this.reserved.has(App.reservationKey(space.id, slot.id)),
      })),
    }));
    const selectedSpace = this.selection ? App.spaceById(this.selection.spaceId) : null;
    const selectedSlot = this.selection ? App.slotById(this.selection.slotId) : null;
    return {
      date: App.today(),
      dateLabel: App.todayLabel(),
      version: this.version,
      spaces,
      selection: this.selection ? {
        ...this.selection,
        spaceName: selectedSpace.name,
        slotLabel: selectedSlot.label,
      } : null,
      latestReservation: this.latestReservation ? { ...this.latestReservation } : null,
      facts: { ...App.FACTS },
    };
  }

  renderSpaces() {
    this.spaceList.replaceChildren();
    const availableCount = App.SPACES.reduce((count, space) => count
      + App.SLOTS.filter((slot) => !this.reserved.has(App.reservationKey(space.id, slot.id))).length, 0);
    this.availabilitySummary.textContent = `${availableCount} of ${App.SPACES.length * App.SLOTS.length} sample blocks available on ${App.todayLabel()} · demo schedule`;
    for (const space of App.SPACES) {
      const card = App.element("article", undefined, "space-card");
      const top = App.element("div", undefined, "space-card-top");
      top.append(
        App.element("span", space.icon, "space-icon"),
        App.element("span", space.kind, "space-kind"),
        App.element("span", `Up to ${space.capacity} people`, "space-capacity"),
      );
      card.append(
        top,
        App.element("h3", space.name),
        App.element("p", space.description, "space-description"),
      );
      const features = App.element("ul", undefined, "space-features");
      for (const feature of space.features) {
        features.append(App.element("li", feature));
      }
      card.append(features, App.element("p", "Today’s study blocks", "slot-heading"));
      const slots = App.element("div", undefined, "slot-list");
      for (const slot of App.SLOTS) {
        const key = App.reservationKey(space.id, slot.id);
        const reserved = this.reserved.has(key);
        const selected = this.selection?.spaceId === space.id && this.selection?.slotId === slot.id;
        const button = App.element("button", undefined, "slot-option");
        button.type = "button";
        button.disabled = reserved;
        button.setAttribute("aria-pressed", selected ? "true" : "false");
        button.setAttribute("aria-label", `${reserved ? "Unavailable" : selected ? "Selected" : "Available"} ${slot.label} in ${space.name} on ${App.todayLabel()}`);
        button.append(
          App.element("span", slot.label, "slot-time"),
          App.element("span", reserved ? "Reserved in demo" : selected ? "Selected" : "Available", "slot-availability"),
        );
        button.addEventListener("click", () => {
          const result = this.updateSelection({ spaceId: space.id, slotId: slot.id });
          if (!result.ok) {
            this.selectionStatus.textContent = result.reason;
          }
        });
        slots.append(button);
      }
      card.append(slots);
      this.spaceList.append(card);
    }
  }

  renderSelection() {
    if (this.selection) {
      const space = App.spaceById(this.selection.spaceId);
      const slot = App.slotById(this.selection.slotId);
      this.selectionSummary.textContent = `${space.name} · ${slot.label} · ${App.todayLabel()}`;
    } else {
      this.selectionSummary.textContent = "Choose a room and time to get started.";
    }
    this.reserveButton.disabled = this.selection === null;
    this.receipt.hidden = this.latestReservation === null;
    if (this.latestReservation) {
      this.receiptSummary.textContent = `${this.latestReservation.spaceName} · ${this.latestReservation.slotLabel} · ${this.latestReservation.dateLabel}`;
      this.receiptCode.textContent = this.latestReservation.code;
    }
  }

  updateSelection(args) {
    const space = App.spaceById(args.spaceId);
    if (!space) {
      return App.refusal("Choose a study space listed on this page.", "spaceId");
    }
    const slot = App.slotById(args.slotId);
    if (!slot) {
      return App.refusal("Choose a time block listed on this page.", "slotId");
    }
    if (this.reserved.has(App.reservationKey(space.id, slot.id))) {
      return App.refusal("That time block is no longer available. Read the current schedule and choose another.", "slotId");
    }
    if (this.selection?.spaceId !== space.id || this.selection?.slotId !== slot.id) {
      this.selection = { spaceId: space.id, slotId: slot.id };
      this.version += 1;
    }
    this.selectionStatus.textContent = "";
    this.bookingStatus.textContent = "";
    this.renderSpaces();
    this.renderSelection();
    return { ok: true, ...this.getState() };
  }

  checkBooking(args) {
    if (!Number.isInteger(args.expectedVersion) || args.expectedVersion !== this.version) {
      return App.refusal("The page changed since the schedule was read. Read the current state and try again.", "expectedVersion");
    }
    const space = App.spaceById(args.spaceId);
    if (!space) {
      return App.refusal("Choose a study space listed on this page.", "spaceId");
    }
    const slot = App.slotById(args.slotId);
    if (!slot) {
      return App.refusal("Choose a time block listed on this page.", "slotId");
    }
    if (this.selection?.spaceId !== space.id || this.selection?.slotId !== slot.id) {
      return App.refusal("Select this available time block on the page before reserving it.", "slotId");
    }
    if (this.reserved.has(App.reservationKey(space.id, slot.id))) {
      return App.refusal("That time block is no longer available. Read the current schedule and choose another.", "slotId");
    }
    return {
      ok: true,
      spaceName: space.name,
      capacity: space.capacity,
      slotLabel: slot.label,
      date: App.today(),
      dateLabel: App.todayLabel(),
    };
  }

  confirmBooking(args) {
    const check = this.checkBooking(args);
    if (!check.ok) {
      return check;
    }
    const key = App.reservationKey(args.spaceId, args.slotId);
    this.reserved.add(key);
    const reservation = {
      code: `NS-${String(this.nextReservationNumber).padStart(4, "0")}`,
      spaceId: args.spaceId,
      slotId: args.slotId,
      spaceName: check.spaceName,
      slotLabel: check.slotLabel,
      date: check.date,
      dateLabel: check.dateLabel,
    };
    this.nextReservationNumber += 1;
    this.latestReservation = reservation;
    this.selection = null;
    this.version += 1;
    this.bookingStatus.textContent = "";
    this.selectionStatus.textContent = "";
    this.renderSpaces();
    this.renderSelection();
    return { ok: true, reservation: { ...reservation }, version: this.version };
  }

  onReserve(event) {
    event.preventDefault();
    if (!this.selection) {
      this.bookingStatus.textContent = "Choose an available space and time first.";
      return;
    }
    const args = {
      ...this.selection,
      expectedVersion: this.version,
    };
    const check = this.checkBooking(args);
    if (!check.ok) {
      this.bookingStatus.textContent = check.reason;
      return;
    }
    this.openBookingReview(args, check);
  }

  openBookingReview(args, check) {
    const dialog = document.createElement("dialog");
    dialog.className = "booking-review";
    dialog.setAttribute("aria-labelledby", "booking-review-title");

    const eyebrow = App.element("p", "DEMO RESERVATION", "review-eyebrow");
    const heading = App.element("h2", "Review your session");
    heading.id = "booking-review-title";
    heading.tabIndex = -1;
    heading.autofocus = true;
    const intro = App.element("p", "Check the details before saving. You can keep it unreserved if anything looks wrong.", "review-intro");
    const details = document.createElement("dl");
    for (const [label, value] of [
      ["Study space", check.spaceName],
      ["Date", check.dateLabel],
      ["Time", check.slotLabel],
      ["Capacity", `${check.capacity} people`],
    ]) {
      details.append(App.element("dt", label), App.element("dd", value));
    }
    const disclaimer = App.element(
      "p",
      "Demo only: this saves a sample reservation in this browser tab. It does not contact the campus or reserve a real room.",
      "review-demo-note",
    );
    const actions = App.element("div", undefined, "review-actions");
    const decline = App.element("button", "Keep it unreserved");
    decline.type = "button";
    decline.addEventListener("click", dialog.close.bind(dialog, "decline"));
    const confirm = App.element("button", "Save demo reservation", "review-confirm");
    confirm.type = "button";
    confirm.addEventListener("click", () => {
      const result = this.confirmBooking(args);
      if (!result.ok) {
        this.bookingStatus.textContent = result.reason;
      }
      dialog.close(result.ok ? "confirm" : "stale");
    });
    actions.append(decline, confirm);
    dialog.append(eyebrow, heading, intro, details, disclaimer, actions);
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (this.latestReservation) {
        this.receipt.focus();
      } else {
        this.reserveButton.focus();
      }
    });
    document.body.append(dialog);
    dialog.showModal();
  }
}

App.page = new App();
App.page.start();
