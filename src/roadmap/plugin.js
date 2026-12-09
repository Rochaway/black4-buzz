// ---- buzz-ui kit: stamped from kit/buzz-ui.js by `npm run kit`; edit it there ----
// Black 4's Buzz UI kit: Buzz's own design-system primitives (Buzz 1.0.4,
// block/buzz-app `src/shared/design-system/ui`) drawn as plain elements with
// Buzz's classes, data attributes and structure, so Buzz's stylesheet paints
// them and a plugin screen looks like Buzz's own.
//
// The one place a Black 4 plugin draws a control. `npm run kit` stamps this
// file, unchanged, into every plugin that carries the kit markers (Buzz runs
// no build, so each plugin.js holds its own copy); `npm run check` refuses a
// stale copy. What it uses of Buzz is listed in kit/uses.json, which the Buzz
// canary checks every day. Rules: kit/README.md.
//
// It must run at a module's top level and inside a plugin's apply(), so it
// declares one function and nothing else.

/** Each part takes what Buzz's component takes, in Buzz's names.
 * `nativeSelect`: draw dropdowns as the pill over a native <select> (the OS
 * menu opens) instead of Buzz's popup. */
function buzzUi(React, { nativeSelect = false } = {}) {
  // Tabler icons 3.46 (chevron-down, check, loader-2): Buzz's CaretDownIcon, CheckIcon and CircleNotchIcon.
  // Tabler icons 3.46 (Buzz draws the same shapes with its own icon set).
  const ICON = { chevron: "M6 9l6 6l6 -6", check: "M5 12l5 5l10 -10", loader: "M12 3a9 9 0 1 0 9 9",
    back: ["M5 12l14 0", "M5 12l6 6", "M5 12l6 -6"],
    refresh: ["M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4", "M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"],
    decisions: ["M3.5 5.5l1.5 1.5l2.5 -2.5", "M3.5 11.5l1.5 1.5l2.5 -2.5", "M3.5 17.5l1.5 1.5l2.5 -2.5", "M11 6l9 0", "M11 12l9 0", "M11 18l9 0"],
    route: ["M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0", "M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4", "M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5"],
    inbox: ["M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z", "M4 13h3l3 3h4l3 -3h3"],
    dots: ["M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"],
    x: ["M18 6l-12 12", "M6 6l12 12"],
    robot: ["M6 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -4", "M12 2v2", "M9 12v9", "M15 12v9", "M5 16l4 -2", "M15 14l4 2", "M9 18h6", "M10 8v.01", "M14 8v.01"],
    link: ["M9 15l6 -6", "M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464", "M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463"],
    // chevron-up, chevron-down, currency-dollar, users, alert-triangle, minus
    up: "M6 15l6 -6l6 6", down: "M6 9l6 6l6 -6", right: "M9 6l6 6l-6 6",
    money: ["M16.7 8a3 3 0 0 0 -2.7 -2h-4a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6h-4a3 3 0 0 1 -2.7 -2", "M12 3v3m0 12v3"],
    people: ["M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0", "M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2", "M16 3.13a4 4 0 0 1 0 7.75", "M21 21v-2a4 4 0 0 0 -3 -3.85"],
    alert: ["M12 9v4", "M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z", "M12 16h.01"],
    minus: "M5 12l14 0",
    // clock (a scheduled job), message (asked in a conversation), sparkles (on its own)
    clock: ["M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0", "M12 7v5l3 3"],
    message: ["M8 9h8", "M8 13h6", "M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z"],
    sparkles: ["M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z"],
    // search, plus, columns, list, edit, lock, circle-dot, arrow-right, circle-check
    search: ["M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0", "M21 21l-6 -6"],
    plus: ["M12 5l0 14", "M5 12l14 0"],
    columns: ["M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z", "M9 4l0 16", "M15 4l0 16"],
    list: ["M9 6l11 0", "M9 12l11 0", "M9 18l11 0", "M5 6l0 .01", "M5 12l0 .01", "M5 18l0 .01"],
    edit: ["M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1", "M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415z", "M16 5l3 3"],
    lock: ["M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z", "M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M8 11v-4a4 4 0 1 1 8 0v4"],
    circleDot: ["M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"],
    arrowRight: ["M5 12l14 0", "M13 18l6 -6", "M13 6l6 6"],
    circleCheck: ["M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M9 12l2 2l4 -4"],
    // bulb (How Agents Work: "now I get it")
    bulb: ["M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7", "M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3", "M9.7 17l4.6 0"],
    // external-link, pin, server, radar (Command Center), terminal, copy
    external: ["M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6", "M11 13l9 -9", "M15 4h5v5"],
    pin: ["M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5 -1.5l1.5 -4l4 -4", "M9 15l-4.5 4.5", "M14.5 4l5.5 5.5"],
    server: ["M3 4m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3z", "M3 12m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3z", "M7 8l0 .01", "M7 16l0 .01"],
    radar: ["M21 12h-8a1 1 0 1 0 -1 1v8a9 9 0 0 0 9 -9", "M16 9a5 5 0 1 0 -7 7", "M20.486 9a9 9 0 1 0 -11.482 11.495"],
    terminal: ["M5 7l5 5l-5 5", "M12 19l7 0"],
    // settings (a gear), user, key: the guide's Technical details and its flow's marks
    settings: ["M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065z", "M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"],
    user: ["M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0", "M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"],
    key: ["M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0z", "M15 9h.01"],
    copy: ["M7 7m0 2.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z", "M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"] };
  const h = React.createElement;
  const Fragment = React.Fragment;
  /** The variants each part takes, all ones Buzz styles (kit/uses.json
   * lists the same; the canary checks them). Anything else draws the first. */
  const VARIANTS = {
    Group: { layout: ["rows"] },
    Button: { variant: ["subtle", "prominent", "outline", "destructive", "ghost", "link"], size: ["md", "sm", "text"], shape: ["capsule", "control"] },
    Header: { level: [2, 3, 4] },
    Input: { controlSize: ["md", "sm"] },
    Stack: { gap: [4, 2, "section"] },
    Column: { gap: [4, 2] },
    Tabs: { variant: ["panel", "segmented"] },
    Avatar: { size: ["small", "compact", "tiny"] },
    Badge: { tone: ["neutral", "success"] },
  };
  const one = (list, value) => (list.includes(value) ? value : list[0]);
  const icon = (path, size, props = {}) => h("svg", { xmlns: "http://www.w3.org/2000/svg", width: `${size / 16}rem`, height: `${size / 16}rem`,
    viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, ...props },
    ...(Array.isArray(path) ? path : [path]).map((d) => h("path", { key: d, d })));

  /** Header.tsx `InlineHeader`: a section's title above its card. */
  const SectionTitle = ({ title, subtitle, id }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-content-header", "data-inline": "" },
      h("div", { className: "buzz-content-header-copy" },
        h("h3", { id, className: "buzz-content-header-title" }, title),
        subtitle ? h("p", { className: "buzz-content-header-subtitle" }, subtitle) : null));

  /** SettingsGroup.tsx: the rounded card. Every direct child is a row. */
  const Group = ({ layout, children }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-settings-group", "data-layout": one(VARIANTS.Group.layout, layout) }, children);

  /** PreferenceRow.tsx: title and muted description left, `trailing` right
   * (an element, or a function of the aria props that name the control).
   * `controlId` makes the title a <label>, as SwitchPreferenceRow does. */
  const Row = ({ id, title, description, trailing, controlId, accessibleTitle, disabled = false, icon: leading }) => {
    const base = React.useId();
    const titleId = `${base}-title`;
    const descriptionId = description ? `${base}-description` : undefined;
    const Title = controlId ? "label" : "div";
    return h("div", { id, "data-buzz-ui": "", className: "buzz-preference-row", "data-variant": "default",
        "data-disabled": disabled || undefined, "data-has-icon": leading ? "" : undefined },
      leading ? h("span", { className: "buzz-preference-row-icon", "aria-hidden": true }, leading) : null,
      h("div", { className: "buzz-preference-row-content" },
        h(Title, { id: titleId, className: "buzz-preference-row-label", htmlFor: controlId, "aria-label": accessibleTitle }, title),
        description ? h("span", { id: descriptionId, className: "buzz-preference-row-description" }, description) : null),
      trailing == null ? null : h("div", { className: "buzz-preference-row-trailing" },
        typeof trailing === "function" ? trailing({ "aria-labelledby": titleId, "aria-describedby": descriptionId }) : trailing));
  };

  /** Button.tsx: variant prominent | subtle | outline | destructive; size sm | md;
   * shape capsule | control. `loading` hides the label under Buzz's spinner.
   * With `href` it is a link that looks the same (Buzz renders links through Button too). */
  const Button = ({ variant, size, shape, type = "button", loading = false, disabled, onClick, href, children, ...props }) => {
    const shared = { ...props, "aria-busy": loading || props["aria-busy"],
      "data-buzz-ui": "", className: "buzz-button", "data-variant": one(VARIANTS.Button.variant, variant),
      "data-size": one(VARIANTS.Button.size, size), "data-button-shape": one(VARIANTS.Button.shape, shape),
      "data-disabled": disabled || loading ? "" : undefined, "data-loading": loading || undefined };
    const body = [
      h("span", { key: "label", className: "buzz-button-label" }, children),
      loading ? icon(ICON.loader, 18, { key: "spinner", className: "buzz-button-spinner" }) : null,
    ];
    if (href) return h("a", { ...shared, href, target: "_blank", rel: "noopener noreferrer", onClick }, ...body);
    return h("button", { ...shared, type, disabled: disabled || loading,
      onClick: (event) => { if (loading || disabled) { event.preventDefault(); return; } onClick?.(event); } }, ...body);
  };

  /** Input.tsx: one line of text. `width` fixes its width (a CSS length). */
  const Input = ({ controlSize, width, ...props }) =>
    h("input", { type: "text", ...props, ...(width ? { style: { width } } : {}), "data-buzz-ui": "", "data-size": one(VARIANTS.Input.controlSize, controlSize), className: "buzz-input" });

  /** Switch.tsx without its own label: the row names it. */
  const Switch = ({ id, checked, disabled, onCheckedChange, ...aria }) =>
    h("button", { type: "button", role: "switch", id, "aria-checked": checked, ...aria, disabled,
        "data-buzz-ui": "", className: "buzz-switch-control",
        "data-checked": checked ? "" : undefined, "data-disabled": disabled ? "" : undefined,
        onClick: () => { if (!disabled) onCheckedChange(!checked); } },
      h("span", { className: "buzz-switch-thumb" }));

  /** SwitchPreferenceRow.tsx. */
  const SwitchRow = ({ id, label, description, checked, disabled, onCheckedChange }) => {
    const generated = React.useId();
    const controlId = id ?? generated;
    return h(Row, { title: label, description, controlId, disabled,
      trailing: (aria) => h(Switch, { ...aria, id: controlId, "aria-label": label, checked, disabled, onCheckedChange }) });
  };

  const chevron = () => h("span", { "aria-hidden": true }, icon(ICON.chevron, 14, { className: "buzz-dropdown-chevron" }));
  const shown = (current, placeholder) => h("span", { className: "buzz-select-value-content" },
    h("span", { className: "buzz-select-value-text" },
      h("span", { className: "buzz-select-value", title: current?.label, "data-placeholder": current ? undefined : "" }, current?.label ?? placeholder)));

  /** Select.tsx variant "compact" (shape "control": variant "preference"):
   * the closed pill is Buzz's outline sm Button inside `.buzz-select`; the open
   * menu is a listbox in Buzz's popup classes, shown through the native
   * popover attribute (the top layer, so no scroller clips it), placed under
   * the pill. Arrow keys move, Enter picks, Escape and a click outside close.
   * Options: { id, label, detail?, unavailable? } (unavailable: shown, not
   * pickable, unless it is the current one). */
  const Popup = ({ label, value, options, onChange, disabled, shape = "capsule", title, placeholder = "Choose", describedBy }) => {
    const id = React.useId();
    const [open, setOpen] = React.useState(false);
    const trigger = React.useRef(null);
    const popup = React.useRef(null);
    const current = options.find((option) => option.id === value);
    React.useLayoutEffect(() => {
      const list = popup.current;
      const at = trigger.current;
      if (!list || !at || typeof document === "undefined") return undefined;
      if (!open) { try { list.hidePopover?.(); } catch {} return undefined; }
      const gap = 4;
      list.setAttribute("data-starting-style", "");
      Object.assign(list.style, { position: "fixed", margin: "0", inset: "auto", top: "0px", left: "0px" });
      try { list.showPopover?.(); } catch {}
      // Under the pill (above it when there is more room there), within the window.
      const place = () => {
        const box = at.getBoundingClientRect();
        list.style.setProperty("--anchor-width", `${box.width}px`);
        list.style.setProperty("--available-width", `${window.innerWidth - 16}px`);
        const below = window.innerHeight - box.bottom - gap - 8;
        const above = box.top - gap - 8;
        const side = list.offsetHeight > below && above > below ? "top" : "bottom";
        list.setAttribute("data-side", side);
        list.style.setProperty("--available-height", `${Math.max(120, side === "top" ? above : below)}px`);
        list.style.setProperty("--transform-origin", side === "top" ? "bottom left" : "top left");
        const left = Math.max(8, Math.min(box.left, window.innerWidth - 8 - list.offsetWidth));
        const top = side === "top" ? Math.max(8, box.top - gap - list.offsetHeight) : box.bottom + gap;
        Object.assign(list.style, { top: `${top}px`, left: `${left}px` });
      };
      place();
      const frame = requestAnimationFrame(() => list.removeAttribute("data-starting-style"));
      (list.querySelector('[role="option"][aria-selected="true"]') ?? list.querySelector('[role="option"]:not([data-disabled])'))?.focus({ preventScroll: true });
      const away = (event) => { if (!list.contains(event.target) && !at.contains(event.target)) setOpen(false); };
      const keys = (event) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); at.focus(); } };
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", keys, true);
      window.addEventListener("resize", place);
      document.addEventListener("scroll", place, true);
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener("pointerdown", away, true);
        document.removeEventListener("keydown", keys, true);
        window.removeEventListener("resize", place);
        document.removeEventListener("scroll", place, true);
      };
    }, [open]);
    const pick = (option) => {
      if (!option || (option.unavailable && option.id !== value)) return;
      setOpen(false);
      trigger.current?.focus?.();
      if (option.id !== value) onChange(option.id);
    };
    return h("div", { "data-buzz-ui": "", className: "buzz-select text-body", "data-variant": "compact", "data-appearance": "outlined" },
      h("span", { id: `${id}-label`, className: "sr-only" }, label),
      h(Button, { ref: trigger, variant: "outline", size: "sm", shape, disabled, title,
          role: "combobox", "aria-haspopup": "listbox", "aria-expanded": open, "aria-controls": `${id}-list`, "aria-label": label,
          "aria-describedby": describedBy, "data-popup-open": open ? "" : undefined,
          onClick: () => setOpen((value) => !value),
          onKeyDown: (event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); } } },
        shown(current, placeholder), chevron()),
      h("div", { ref: popup, id: `${id}-list`, role: "listbox", popover: "manual", "aria-labelledby": `${id}-label`,
          "data-buzz-ui": "", className: "buzz-select-popup text-body", "data-variant": "compact",
          onKeyDown: (event) => {
            const items = [...event.currentTarget.querySelectorAll('[role="option"]:not([data-disabled])')];
            const index = items.indexOf(document.activeElement);
            if (event.key === "ArrowDown") { event.preventDefault(); items[Math.min(index + 1, items.length - 1)]?.focus(); }
            else if (event.key === "ArrowUp") { event.preventDefault(); items[Math.max(index - 1, 0)]?.focus(); }
            else if (event.key === "Home") { event.preventDefault(); items[0]?.focus(); }
            else if (event.key === "End") { event.preventDefault(); items[items.length - 1]?.focus(); }
            else if ((event.key === "Enter" || event.key === " ") && index >= 0) { event.preventDefault(); pick(options.find((option) => option.id === items[index].dataset.value)); }
            else if (event.key === "Tab") setOpen(false);
          } },
        ...options.map((option) => {
          const selected = option.id === value;
          const unavailable = !!option.unavailable && !selected;
          return h("div", { key: option.id, role: "option", tabIndex: -1, "data-value": option.id,
              "aria-selected": selected, "aria-disabled": unavailable || undefined, "data-disabled": unavailable ? "" : undefined,
              className: "buzz-select-option", "data-selected": selected ? "" : undefined,
              onPointerMove: (event) => { if (!unavailable && document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true }); },
              onFocus: (event) => event.currentTarget.setAttribute("data-highlighted", ""),
              onBlur: (event) => event.currentTarget.removeAttribute("data-highlighted"),
              onClick: () => pick(option) },
            h("span", { className: "buzz-select-option-main" },
              h("span", { className: "buzz-select-option-content" }, option.label,
                option.detail ? h("span", { className: "buzz-select-option-description text-body-sm text-subtle" }, option.detail) : null)),
            h("span", { className: "buzz-select-indicator", "data-selected": selected ? "" : undefined },
              icon(ICON.check, 14)));
        })));
  };

  /** The same closed pill over a transparent native <select>: the OS menu
   * opens. The pill shows no hover or open state (the select takes the pointer). */
  const Native = ({ label, value, options, onChange, disabled, shape = "capsule", title, placeholder = "Choose", describedBy }) => {
    const current = options.find((option) => option.id === value);
    return h("div", { "data-buzz-ui": "", className: "buzz-select text-body", "data-variant": "compact", "data-appearance": "outlined", style: { position: "relative" } },
      h(Button, { variant: "outline", size: "sm", shape, disabled, title, tabIndex: -1, "aria-hidden": true }, shown(current, placeholder), chevron()),
      h("select", { "aria-label": label, "aria-describedby": describedBy, value, disabled, onChange: (event) => onChange(event.target.value),
          style: { position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: disabled ? "not-allowed" : "pointer", font: "inherit" } },
        ...options.map((option) => h("option", { key: option.id, value: option.id, disabled: !!option.unavailable && option.id !== value }, option.label))));
  };
  const Pill = nativeSelect ? Native : Popup;

  /** Field.tsx around Textarea.tsx (AgentInstructions): label, the text, a
   * muted description or the error. */
  const TextField = ({ label, description, error, optional = false, value, onChange, rows = 8, maxLength, placeholder, disabled, autoFocus, onKeyDown }) => {
    const id = React.useId();
    return h("div", { "data-buzz-ui": "", className: "buzz-field" },
      h("label", { className: "buzz-field-label", htmlFor: id }, label,
        optional ? h(Fragment, null, " ", h("span", { className: "buzz-field-optional" }, "Optional")) : null),
      h("textarea", { id, rows, maxLength, placeholder, value, disabled, autoFocus, onKeyDown,
        "data-buzz-ui": "", className: "buzz-textarea", "data-variant": "text", "data-surface": "inset", "data-appearance": "outlined",
        "data-invalid": error ? "" : undefined, "aria-invalid": error ? "true" : undefined,
        onChange: (event) => onChange(event.target.value) }),
      description && !error ? h("p", { className: "buzz-field-description" }, description) : null,
      error ? h("div", { className: "buzz-field-error-track" }, h("div", { role: "alert", className: "buzz-field-error" }, error)) : null);
  };

  // Layout, in the spacing Buzz's Settings screens use (Tailwind utilities
  // Buzz itself uses, so its stylesheet has them).
  const GAPS = { 2: "grid gap-2", 4: "grid gap-4", section: "grid gap-section-gap" };
  const each = (children) => (Array.isArray(children) ? children : [children]);
  /** A column of sections, cards or fields. `as: "form"` makes it the form
   * (with `onSubmit`); gap 4 between sections, 2 within a field. */
  const Stack = ({ as = "div", gap, onSubmit, children }) =>
    h(as, { className: GAPS[one(VARIANTS.Stack.gap, gap)], onSubmit, style: { gridTemplateColumns: "minmax(0, 1fr)" } }, ...each(children));
  /** Builderlab's sign-in column: lines and a button, left-aligned. */
  const Column = ({ gap, children }) =>
    h("div", { "data-buzz-ui": "", className: one(VARIANTS.Column.gap, gap) === 2 ? "flex flex-col items-start gap-2" : "flex flex-col items-start gap-4" }, ...each(children));
  /** A row of buttons that wraps. */
  const Actions = ({ children }) => h("div", { className: "flex flex-wrap items-center gap-3" }, ...each(children));

  // ---- Cards, pages and panels ------------------------------------------------

  /** Header.tsx (not inline): a settings card's or page's title, with an
   * optional eyebrow, subtitle and actions. In Settings it reads as Buzz's own
   * card titles (GitHub, Claude). */
  const Header = ({ title, subtitle, eyebrow, actions, id, level }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-content-header" },
      h("div", { className: "buzz-content-header-copy" },
        eyebrow ? h("p", { className: "buzz-content-header-eyebrow" }, eyebrow) : null,
        h(`h${one(VARIANTS.Header.level, level)}`, { id, className: "buzz-content-header-title" }, title),
        subtitle ? h("p", { className: "buzz-content-header-subtitle" }, subtitle) : null),
      actions ? h("div", { className: "buzz-content-header-actions" }, ...each(actions)) : null);

  /** IconButton.tsx: a ghost icon button. `glyph` is an ICON name; `large`
   * draws the 18px artwork Buzz uses in a panel header (16px elsewhere).
   * Name it with `label`. */
  const IconButton = ({ label, glyph, large = false, disabled, onClick, ...props }) =>
    h("button", { type: "button", ...props, "aria-label": label, title: props.title ?? label, disabled,
        "data-buzz-ui": "", className: "buzz-button", "data-variant": "ghost", "data-size": "sm", "data-button-shape": "capsule",
        "data-icon-variant": "ghost", "data-icon-size": "sm", "data-icon-shape": "control", "data-disabled": disabled ? "" : undefined,
        onClick: (event) => { if (!disabled) onClick?.(event); } },
      h("span", { className: "buzz-button-label" }, icon(ICON[glyph] ?? ICON.check, large ? 18 : 16)));

  // ---- Semantic tint palette (light + dark adaptive via color-mix) ------------
  const TINT = {
    cyan: "#2aa3c8",
    amber: "#e5a91a",
    violet: "#8b7ae8",
    teal: "#16b8a6",
    magenta: "#d94690",
  };
  const tintDot = (tone) => (TINT[tone] ? { background: TINT[tone] } : { background: "var(--text-secondary)" });
  const tintSurface = (tone) => (TINT[tone] ? {
    background: `color-mix(in srgb, ${TINT[tone]} 14%, var(--surface-panel))`,
    color: `color-mix(in srgb, ${TINT[tone]} ${tone === "amber" ? "64%" : "72%"}, var(--text-standard))`,
    border: `1px solid color-mix(in srgb, ${TINT[tone]} 26%, transparent)`,
  } : {
    background: "var(--surface-inset)",
    color: "var(--text-secondary)",
    border: "1px solid var(--border-standard)",
  });

  /** PanelHeader.tsx: a page's or drill-in's bar: `navigation` (a back
   * IconButton) first, the title (or custom `lead`), optional `meta` pill,
   * then `actions`. `glyph`: a dock page's own title, drawn as Buzz's pages
   * draw theirs (PanelHeaderLabel: inset, with its icon). `transparent` sits
   * cleanly over a Page's aurora wash. */
  const PanelHeader = ({ title, lead, meta, navigation, actions, glyph, transparent = false }) =>
    h("header", { "data-buzz-ui": "", className: "panel-header", "data-variant": "default",
        style: transparent ? { background: "transparent", borderBottom: "none" } : undefined },
      navigation ?? null,
      h("div", { className: "panel-header-title", style: lead || meta ? { display: "flex", alignItems: "center", gap: "var(--space-2)", minWidth: 0 } : undefined },
        ...(lead != null ? each(lead) : [glyph
          ? h("div", { className: "panel-header-label" },
              ICON[glyph] ? h("span", { className: "panel-header-label-icon", "aria-hidden": true }, icon(ICON[glyph], 16)) : null,
              h("h2", null, title))
          : h("h2", { className: "text-label text-primary" }, title)]),
        meta ?? null),
      actions ? h("div", { className: "panel-header-actions" }, ...each(actions)) : null);

  /** A dock page's surface (Panel.tsx, laid out as Shared notes' page):
   * `header` (a PanelHeader) above a scrolling body. `fill`: the body has no
   * inset (an embedded browser or board fills it). `aurora`: subtle Buzz
   * pastel wash behind the header and toolbar, fading into the panel surface. */
  const Page = ({ label, header, fill = false, aurora = false, onFocus, onBlur, children }) =>
    h("section", { className: "panel", "data-buzz-surface": "", "data-shape": "panel", "aria-label": label, onFocus, onBlur },
      h("div", { "data-buzz-ui": "", style: { position: aurora ? "relative" : undefined, isolation: aurora ? "isolate" : undefined, display: "flex", flexDirection: "column", height: "100%", minHeight: 0, containerType: "inline-size" } },
        aurora ? h("div", { "aria-hidden": true, style: {
          position: "absolute", top: 0, left: 0, right: 0, height: "8.75rem", pointerEvents: "none", zIndex: 0,
          background: [
            "radial-gradient(48% 120% at 14% 0%, rgba(56, 189, 248, 0.20) 0%, rgba(56, 189, 248, 0) 72%)",
            "radial-gradient(46% 120% at 50% 0%, rgba(139, 122, 232, 0.16) 0%, rgba(139, 122, 232, 0) 70%)",
            "radial-gradient(44% 120% at 84% 0%, rgba(232, 121, 176, 0.16) 0%, rgba(232, 121, 176, 0) 70%)",
            "linear-gradient(180deg, rgba(139, 122, 232, 0.05) 0%, rgba(255, 255, 255, 0) 100%)",
          ].join(", "),
        } }) : null,
        aurora && header ? h("div", { style: { position: "relative", zIndex: 2, flex: "0 0 auto" } }, header) : (header ?? null),
        h("div", { style: fill ? { position: aurora ? "relative" : undefined, zIndex: aurora ? 1 : undefined, display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }
            : { position: aurora ? "relative" : undefined, zIndex: aurora ? 1 : undefined, overflow: "auto", padding: "var(--space-4)", display: "flex", flexDirection: "column", gap: "var(--space-4)", minHeight: 0, flex: 1 } },
          ...each(children))));

  /** A drill-in inside a panel (PanelSubview): its bar stays put while the body scrolls. */
  const Subview = ({ header, footer, children }) =>
    h("div", { "data-buzz-ui": "", style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } }, header, ...each(children), footer ?? null);
  /** A panel's whole surface (a Subview's frame), which knows when it has focus. */
  const Surface = ({ label, onFocus, onBlur, children }) =>
    h("div", { "data-buzz-ui": "", role: "region", "aria-label": label, onFocus, onBlur, style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } }, ...each(children));
  /** A side panel's body: Buzz leaves the inset to the panel (as GitHub's). */
  const PanelBody = ({ fit = false, children }) =>
    h("div", { "data-buzz-ui": "", style: { padding: "var(--space-panel-inset)", overflowY: fit ? "hidden" : "auto", minHeight: 0, flex: 1, display: "flex", flexDirection: "column", gap: "var(--space-4)", color: "var(--text-standard)" } },
      ...each(children));

  /** A child that fills the rest of a `fill` page (an embedded browser). */
  const Fill = ({ children }) => h("div", { style: { flex: 1, minHeight: 0, display: "flex" } }, ...each(children));
  /** A bar above a page's body (Activity's toolbar). `trailing` sits right-aligned.
   * `flush` lets Buzz underline tabs rest cleanly on the bottom hairline border. */
  const Toolbar = ({ trailing, flush = false, transparent = false, children }) =>
    h("div", { "data-buzz-ui": "", style: { display: "flex", flex: "0 0 auto", minHeight: flush ? "2.75rem" : "var(--size-panel-header)", flexWrap: "wrap", alignItems: "center",
      justifyContent: trailing ? "space-between" : undefined,
      gap: "var(--space-2)",
      padding: flush ? "0 var(--space-5)" : "var(--space-2) calc(var(--space-1) + var(--space-2))",
      background: transparent ? "transparent" : undefined,
      borderBottom: "1px solid var(--border-standard)" } },
      trailing ? h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } }, ...each(children)) : each(children),
      trailing ? h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0, paddingBlock: flush ? "var(--space-1)" : undefined } }, ...each(trailing)) : null);

  /** Badge.tsx: non-interactive metadata pill (neutral | success). */
  const Badge = ({ children, tone }) =>
    h("span", { "data-buzz-ui": "", className: "buzz-badge", "data-size": "xs", "data-tone": one(VARIANTS.Badge.tone, tone) }, children);

  /** Tinted Buzz-native capsule pill (stage badge, demand pill, status pill, or
   * interactive upvote/publish pill). Adapts cleanly to light and dark themes. */
  const TonePill = ({ tone = "neutral", dot = false, size = "sm", active = false, srSuffix, onClick, disabled = false, loading = false, title, "aria-label": ariaLabel, children }) => {
    const solid = active && TINT[tone];
    const surface = solid
      ? { background: TINT[tone], color: "#ffffff", border: `1px solid ${TINT[tone]}` }
      : tintSurface(tone);
    const md = size === "md";
    const shared = {
      title, "aria-label": ariaLabel,
      className: "text-caption whitespace-nowrap tabular-nums",
      style: {
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "0.375rem",
        height: md ? "2rem" : onClick ? "1.625rem" : "1.4375rem",
        padding: md ? "0 0.875rem" : onClick ? "0 0.6875rem" : "0 0.5625rem",
        borderRadius: "var(--radius-pill)", fontWeight: 500, lineHeight: 1,
        fontSize: md ? "0.8125rem" : undefined,
        cursor: onClick ? (disabled || loading ? "default" : "pointer") : "default",
        opacity: disabled ? 0.55 : 1,
        ...surface,
      },
    };
    const body = [
      dot ? h("span", { key: "dot", "aria-hidden": true, style: { width: "6px", height: "6px", borderRadius: "var(--radius-pill)", flex: "none", ...(solid ? { background: "#ffffff" } : tintDot(tone)) } }) : null,
      h("span", { key: "label" }, children),
      srSuffix ? h("span", { key: "sr", className: "sr-only" }, srSuffix) : null,
      loading ? h(Spinner, { key: "spin" }) : null,
    ];
    if (onClick) return h("button", { type: "button", ...shared, disabled: disabled || loading, "aria-pressed": active || undefined, onClick }, ...body);
    return h("span", shared, ...body);
  };

  /** Quiet capsule filter pills for secondary toolbar filtering. */
  const FilterPills = ({ label, value, items = [], onChange }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": label, className: "flex flex-wrap items-center gap-1" },
      ...items.map((item) => {
        const active = item.value === value;
        return h("button", {
          key: item.value, type: "button", "aria-pressed": active,
          onClick: () => onChange?.(item.value),
          className: "text-caption whitespace-nowrap",
          style: {
            height: "1.75rem", padding: "0 0.6875rem", borderRadius: "var(--radius-pill)", fontWeight: 500, cursor: "pointer",
            background: active ? "var(--surface-inset)" : "transparent",
            color: active ? "var(--text-standard)" : "var(--text-secondary)",
            border: active ? "1px solid var(--border-standard)" : "1px solid transparent",
          },
        }, item.label);
      }));

  /** Quiet inset content card with an optional muted header label and trailing count. */
  const ContextBox = ({ label, trailing, inset = true, padded = true, children }) =>
    h("section", { "data-buzz-ui": "", style: { display: "flex", flexDirection: "column", gap: "var(--space-2)", minWidth: 0 } },
      label || trailing ? h("div", { className: "flex items-center justify-between gap-2" },
        label ? h("span", { className: "text-caption text-subtle", style: { fontWeight: 500 } }, label) : h("span", null),
        trailing != null ? h("span", { className: "text-caption text-subtle tabular-nums" }, String(trailing)) : null) : null,
      h("div", {
        style: {
          minWidth: 0, overflow: "hidden",
          borderRadius: "var(--radius-container)",
          border: "1px solid var(--border-standard)",
          background: inset ? "var(--surface-inset)" : "var(--surface-panel)",
          padding: padded ? "var(--space-3) var(--space-4)" : 0,
          color: "var(--text-standard)",
        },
      }, ...each(children)));

  /** SearchField.tsx (default InputGroup variant): search icon, native search
   * input, optional shortcut keycap hint when empty, and clear IconButton when non-empty. */
  const SearchField = ({ value, onChange, label = "Search", placeholder = "Search", disabled = false, width, inputRef, shortcut }) => {
    const localRef = React.useRef(null);
    const ref = inputRef ?? localRef;
    return h("div", { "data-buzz-ui": "", "data-surface": "inset", className: "buzz-input-group",
        style: { width: width ?? "15rem", maxWidth: "100%", minWidth: width ? undefined : "11rem" } },
      h("span", { className: "buzz-input-leading", "aria-hidden": true }, icon(ICON.search, 16)),
      h("input", { ref, type: "search", "data-buzz-ui": "", className: "buzz-input", "aria-label": label,
        placeholder, value, disabled, autoCorrect: "off", autoCapitalize: "none", spellCheck: false,
        onChange: (event) => onChange(event.target.value) }),
      value ? h("span", { className: "buzz-input-trailing" },
        h(IconButton, { label: `Clear ${label.toLowerCase()}`, glyph: "x", disabled, onClick: () => { onChange(""); ref.current?.focus?.(); } }))
        : shortcut ? h("span", { className: "buzz-input-trailing", "aria-hidden": true }, h(Kbd, null, shortcut)) : null);
  };

  /** EmptyState.tsx. `frame` "none" drops the card border. */
  const EmptyState = ({ glyph, title, description, action, frame }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-empty-state", "data-frame": frame === "none" ? "none" : undefined },
      h("div", { className: "buzz-empty-state-content" },
        glyph ? h("span", { className: "buzz-empty-state-icon", "aria-hidden": true }, icon(ICON[glyph], 32)) : null,
        h("div", { className: "buzz-empty-state-copy" },
          h("h3", { className: "buzz-empty-state-title" }, title),
          description ? h("p", { className: "buzz-empty-state-description" }, description) : null),
        action ? h("div", { className: "buzz-empty-state-action" }, action) : null));

  /** NavigationItem.tsx (variant row): a list row that opens something.
   * `multiline` lets the label wrap. */
  const NavItem = ({ label, trailing, selected = false, multiline = false, onClick, ...props }) =>
    h("button", { type: "button", ...props, "data-buzz-ui": "", className: "navigation-item", "data-variant": "row",
        "data-selected": selected ? "" : undefined, "aria-current": selected ? "page" : undefined, "data-multiline": multiline ? "" : undefined, onClick },
      h("span", { className: "navigation-item-label" }, label),
      trailing == null ? null : h("span", { className: "navigation-item-trailing" }, trailing));

  /** Tabs.tsx, variant "panel" size "sm": pick one of a few items. The
   * indicator is measured from the selected tab, as Base UI does. */
  const Tabs = ({ label, value, items, onChange, variant = "panel" }) => {
    const list = React.useRef(null);
    const bar = React.useRef(null);
    React.useLayoutEffect(() => {
      const place = () => {
        const tab = list.current?.querySelector?.('[role="tab"][aria-selected="true"]');
        if (!tab || !bar.current) return;
        bar.current.style.setProperty("--active-tab-left", `${tab.offsetLeft}px`);
        bar.current.style.setProperty("--active-tab-width", `${tab.offsetWidth}px`);
        bar.current.hidden = false;
      };
      place();
      const watch = typeof ResizeObserver === "function" && list.current ? new ResizeObserver(place) : null;
      watch?.observe(list.current);
      return () => watch?.disconnect();
    }, [value, items.length]);
    const keys = (event) => {
      const at = items.findIndex((item) => item.value === value);
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step || at < 0) return;
      event.preventDefault();
      const next = items[(at + step + items.length) % items.length];
      onChange(next.value);
      requestAnimationFrame?.(() => list.current?.querySelector?.('[role="tab"][aria-selected="true"]')?.focus());
    };
    return h("div", { "data-buzz-ui": "", className: "buzz-tabs", "data-variant": one(VARIANTS.Tabs.variant, variant), "data-size": "sm", "data-orientation": "horizontal" },
      h("div", { ref: list, role: "tablist", "aria-label": label, "aria-orientation": "horizontal", className: "buzz-tabs-list", "data-orientation": "horizontal", onKeyDown: keys },
        h("span", { ref: bar, className: "buzz-tabs-indicator", hidden: true }),
        ...items.map((item) => {
          const selected = item.value === value;
          return h("span", { key: item.value, className: "buzz-tabs-item" },
            h("button", { type: "button", role: "tab", className: "buzz-tabs-tab", title: item.label, "aria-selected": selected, tabIndex: selected ? 0 : -1,
                "data-selected": selected ? "" : undefined, "data-orientation": "horizontal", "data-tab-value": item.value, onClick: () => onChange(item.value) },
              item.tone ? h("span", { "aria-hidden": true, style: { width: "7px", height: "7px", borderRadius: "var(--radius-pill)", flex: "none", ...tintDot(item.tone) } }) : null,
              h("span", null, item.label),
              item.count > 0 ? h(CountBadge, { count: item.count, label: `${item.count} ${item.label}` }) : null,
              !item.count && item.dot ? h(Dot, { label: `${item.label} updated` }) : null));
        })));
  };

  /** Accordion.tsx, variant "form", one item: a section that opens. */
  const Disclosure = ({ title, glyph, children, defaultOpen = false }) => {
    const id = React.useId();
    const [open, setOpen] = React.useState(defaultOpen);
    return h("div", { "data-buzz-ui": "", className: "buzz-accordion", "data-variant": "form" },
      h("div", { className: "buzz-accordion-item" },
        h("h3", { className: "buzz-accordion-heading" },
          h("button", { type: "button", id: `${id}-trigger`, className: "buzz-accordion-trigger text-body", "aria-expanded": open, "aria-controls": `${id}-panel`,
              onClick: () => setOpen(!open) },
            // `glyph`: an ICON name drawn before the title (a gear before Technical details).
            h("span", { className: "flex items-center gap-2", style: { minWidth: 0 } }, glyph && ICON[glyph] ? h("span", { "aria-hidden": true, style: { display: "grid", color: "var(--text-secondary)" } }, icon(ICON[glyph], 16)) : null, h("span", null, title)),
            icon(ICON.chevron, 14))),
        h("div", { id: `${id}-panel`, role: "region", "aria-labelledby": `${id}-trigger`, className: "buzz-accordion-panel", hidden: !open },
          open ? children : null)));
  };

  /** CountBadge.tsx: a count (99+ above 99); nothing at 0. `label` says it in words. */
  const CountBadge = ({ count, label }) => count > 0
    ? h("span", { "data-buzz-ui": "", className: "buzz-count-badge", role: "img", "aria-label": label }, count > 99 ? "99+" : String(count))
    : null;
  /** The unread dot Buzz's rows use: something waits on you, without a count. */
  const Dot = ({ label }) =>
    h("span", { role: "img", "aria-label": label, title: label, style: { display: "grid", placeItems: "center", width: "var(--space-2)", height: "var(--space-2)" } },
      h("span", { style: { width: "var(--space-2)", height: "var(--space-2)", borderRadius: "var(--radius-pill)", background: "var(--text-navigation-unread)" } }));

  /** InlineChip.tsx, an inert link chip (what a link renderer shows in a message). */
  const LinkChip = ({ label }) =>
    h("span", { "data-buzz-ui": "", className: "inline-chip", "data-kind": "link", "data-state": "resolved", role: "img", "aria-label": `Link ${label}` },
      icon(ICON.link, 16, { className: "inline-chip-icon" }),
      h("span", { className: "inline-chip-label" }, label));

  /** A one-time code to confirm elsewhere, as Pairing shows its code. */
  const OneTimeCode = ({ code, label = "Code" }) =>
    h("fieldset", { className: "m-0 w-full whitespace-nowrap rounded-xl border border-shell-edge bg-surface px-4 py-4" },
      h("legend", { className: "sr-only" }, label),
      h("span", { className: "sr-only" }, String(code).split("").join(" ")),
      h("span", { "aria-hidden": true, className: "font-mono text-title font-semibold tracking-widest" }, code));
  /** Pairing's code column: the code above its buttons. */
  const CodeColumn = ({ children }) => h("div", { className: "flex w-64 max-w-full shrink-0 flex-col gap-3" }, ...each(children));

  /** A failure with its retry (relay-staff's Failure). */
  const Failure = ({ message, retry, retryLabel = "Retry" }) =>
    h("div", { className: "flex flex-wrap items-center gap-2" },
      h("p", { role: "alert", className: "text-body-sm text-danger" }, message),
      retry ? h(Button, { size: "sm", onClick: retry }, retryLabel) : null);
  /** `.notice`: something that needs a person, not broken (a warning). */
  const Notice = ({ title, children }) =>
    h("div", { role: "status", className: "notice" }, title ? h("h3", null, title) : null, ...each(children));

  // ---- Reviews: the work, the decision and the list ------------------------------

  /** ValueChip.tsx: a short read-only value (a stake, a fact). `glyph`: an
   * ICON name for its 12px mark; `emphasis`: the label in the standard weight
   * (the stake), else the chip's own. */
  /** Buzz's categorical tints (tokens.css: a step-3 surface under step-12
   * text, with a step-11 mark), the tones a chip, a glyph tile or a flow's
   * dot takes. Anything else draws the default. */
  const CATEGORICAL = {
    blue: { background: "var(--surface-categorical-blue)", color: "var(--text-categorical-blue)", mark: "var(--icon-categorical-blue)" },
    green: { background: "var(--surface-categorical-green)", color: "var(--text-categorical-green)", mark: "var(--icon-categorical-green)" },
    amber: { background: "var(--surface-categorical-amber)", color: "var(--text-categorical-amber)", mark: "var(--icon-categorical-amber)" },
    purple: { background: "var(--surface-categorical-purple)", color: "var(--text-categorical-purple)", mark: "var(--icon-categorical-purple)" },
  };
  const tinted = (tone) => (CATEGORICAL[tone] ? { background: CATEGORICAL[tone].background, color: CATEGORICAL[tone].color } : undefined);
  const Chip = ({ label, glyph, picture, title, tone }) =>
    h("span", { "data-buzz-ui": "", className: "buzz-value-chip", style: tinted(tone) },
      // `picture`: a product's own mark (a data URL) in place of a glyph.
      picture ? h("span", { className: "buzz-value-chip-icon", "aria-hidden": true },
        h("img", { src: picture, alt: "", width: 14, height: 14, style: { display: "block", width: "14px", height: "14px", objectFit: "contain" } }))
        : glyph && ICON[glyph] ? h("span", { className: "buzz-value-chip-icon", "aria-hidden": true }, icon(ICON[glyph], 12)) : null,
      h("span", { className: "buzz-value-chip-text", title: title ?? (typeof label === "string" ? label : undefined) }, label));
  /** An explainer card in Diffs' card frame: a glyph on the inset tile, an
   * eyebrow, a title and its body (a step in a flow, a question's answer). */
  const InfoCard = ({ glyph, eyebrow, title, lead, number, tone, accent, badge, children }) => {
    // `number` ("01") sits top right, across from the glyph's tile; `tone`
    // tints the tile with one of Buzz's categorical pairs; `accent` adds a
    // left highlight rule; `badge` sits beside `title`; `lead` is the
    // emphasised line under the title.
    const tile = glyph && ICON[glyph] ? h("span", { "aria-hidden": true, style: { display: "grid", placeItems: "center", width: "var(--size-control)", height: "var(--size-control)",
      borderRadius: "var(--radius-control)", background: CATEGORICAL[tone]?.background ?? "var(--surface-inset)", color: CATEGORICAL[tone]?.mark ?? "var(--text-standard)" } }, icon(ICON[glyph], 18)) : null;
    const accentBorder = accent && CATEGORICAL[accent] ? { borderInlineStart: `3px solid ${CATEGORICAL[accent].mark}` } : undefined;
    return h("article", { "data-buzz-ui": "", style: { ...card, ...accentBorder, display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-4)" } },
      number ? h("span", { className: "flex items-start justify-between gap-2" }, tile ?? h("span"), h("span", { className: "text-caption text-subtle tabular-nums" }, number)) : tile,
      eyebrow ? h("span", { className: "text-caption text-subtle" }, eyebrow) : null,
      title ? (badge
        ? h("div", { className: "flex flex-wrap items-center gap-2" }, h("h3", { className: "m-0 text-label text-standard" }, title), badge)
        : h("h3", { className: "m-0 text-label text-standard" }, title)) : null,
      lead ? h("p", { className: "m-0 text-label-sm text-standard" }, lead) : null,
      ...each(children));
  };
  /** Chips in a row that wraps. */
  const ChipRow = ({ children }) => h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } }, ...each(children));

  // ---- How Agents Work: a page's opening, drawn as Buzz opens a profile ----
  /** ProfileHero's hero (`.hero`, copied) with one of Buzz's backdrop
   * treatments washed in behind it (`--gradient-4`: orchid field by day,
   * ultraviolet by night), the way an agent's picture washes in behind its
   * profile and fades out below. A centred title and lede, then `children`
   * (a FlowStrip). */
  const Hero = ({ label, title, lede, children }) =>
    h("section", { "aria-label": label, className: copied("hero", "hero"), style: { gap: "var(--space-6)", padding: "calc(var(--space-8) + var(--space-4)) var(--space-4) var(--space-6)", textAlign: "center", overflow: "hidden" } },
      h(CopiedStyles),
      h("div", { className: copied("hero", "avatarBackdrop"), "aria-hidden": true },
        h("div", { className: copied("hero", "avatarBackdropImage"), style: { backgroundImage: "var(--gradient-4)", "--profile-backdrop-filter": "none", "--profile-backdrop-scale": "1", "--profile-backdrop-opacity": "0.85" } })),
      h("div", { style: { display: "grid", gap: "var(--space-3)", justifyItems: "center", maxWidth: "40rem" } },
        h("h2", { className: "m-0 text-title text-standard", style: { textWrap: "balance" } }, title),
        lede ? h("p", { className: "m-0 text-body-lg text-secondary", style: { textWrap: "pretty" } }, lede) : null),
      // What follows (a FlowStrip) keeps its width and scrolls sideways when the panel is narrow.
      children ? h("div", { style: { width: "100%", overflowX: "auto", paddingBlock: "var(--space-2)" } }, ...each(children)) : null);

  /** How a request becomes work, as a strip across a hero: agents on a dashed
   * path, each named by a floating callout, Attention's sonar rings (copied)
   * behind the first, and a Human gate (a Switch, set, that no one can flip
   * here) before the last. `stages`: { title, detail, name, picture, glyph,
   * tone, below }; `gate`: { label }. */
  const FlowStrip = ({ label, stages = [], gate }) => {
    const callout = (stage) => h("span", { style: { display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-1h) var(--space-3)", borderRadius: "var(--radius-control)",
        border: "1px solid var(--border-standard)", background: "var(--surface-panel)", boxShadow: "var(--shadow-xs)", whiteSpace: "nowrap" } },
      h("span", { "aria-hidden": true, style: { flex: "none", width: "var(--space-2)", height: "var(--space-2)", borderRadius: "var(--radius-pill)", background: CATEGORICAL[stage.tone]?.mark ?? "var(--text-subtle)" } }),
      h("span", { style: { display: "grid", textAlign: "start" } },
        h("span", { className: "text-label-sm text-standard" }, stage.title),
        stage.detail ? h("span", { className: "text-caption text-subtle" }, stage.detail) : null));
    const node = (stage, index) => h("span", { style: { position: "relative", display: "grid", placeItems: "center", width: "3.75rem", height: "3.75rem" } },
      index === 0 ? h("span", { "aria-hidden": true, style: { position: "absolute", inset: "-2rem", color: "var(--text-subtle)", "--sonar-ring-opacity": 0.2 } },
        ...[0, 1, 2].map((ring) => h("span", { key: ring, className: copied("sonar", "attention-sonar-ring"), style: { inset: `${ring * 15}%` } }))) : null,
      h("span", { style: { position: "relative", display: "grid", placeItems: "center", width: "100%", height: "100%", borderRadius: "50%", background: "var(--surface-panel)",
          border: `1px solid ${index === 0 ? CATEGORICAL[stage.tone]?.mark ?? "var(--border-prominent)" : "var(--border-standard)"}`, boxShadow: "var(--shadow-xs)" } },
        h("span", { "aria-hidden": true, style: { display: "grid", width: "2.5rem", height: "2.5rem" } }, h(AgentPortrait, { name: stage.name, picture: stage.picture })),
        stage.glyph && ICON[stage.glyph] ? h("span", { "aria-hidden": true, style: { position: "absolute", right: "-0.25rem", bottom: "-0.25rem", display: "grid", placeItems: "center", width: "1.375rem", height: "1.375rem",
          borderRadius: "var(--radius-pill)", background: "var(--surface-panel)", border: "1px solid var(--border-standard)", boxShadow: "var(--shadow-xs)", color: "var(--text-secondary)" } }, icon(ICON[stage.glyph], 12)) : null));
    const rows = { display: "grid", gridTemplateRows: "3.25rem 3.75rem 3.25rem", rowGap: "var(--space-2)", justifyItems: "center", minWidth: 0 };
    const gateMark = gate ? h("span", { style: rows },
      h("span"),
      h("span", { role: "img", "aria-label": gate.label, style: { alignSelf: "center", display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-1) var(--space-3) var(--space-1) var(--space-1h)",
          borderRadius: "var(--radius-pill)", border: "1px solid var(--border-standard)", background: "var(--surface-panel)", boxShadow: "var(--shadow-xs)", whiteSpace: "nowrap" } },
        h("span", { "aria-hidden": true, style: { display: "grid", pointerEvents: "none" } }, h(Switch, { checked: true, onCheckedChange: () => {}, tabIndex: -1, "aria-hidden": true })),
        h("span", { className: "text-label-sm text-standard" }, gate.label)),
      h("span")) : null;
    const columns = stages.map((stage, index) => (gate && index === stages.length - 1 ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)")).join(" ");
    return h("div", { role: "group", "aria-label": label, style: { position: "relative", width: "100%", minWidth: "38rem" } },
      h("svg", { "aria-hidden": true, xmlns: "http://www.w3.org/2000/svg", style: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" } },
        h("line", { x1: "4%", x2: "96%", y1: "50%", y2: "50%", stroke: "var(--border-prominent)", strokeWidth: 2, strokeDasharray: "4 6", strokeLinecap: "round" })),
      h("div", { role: "list", style: { position: "relative", display: "grid", gridTemplateColumns: columns, columnGap: "var(--space-2)", alignItems: "center" } },
        ...stages.flatMap((stage, index) => [
          h("span", { key: stage.title, role: "listitem", "aria-label": stage.detail ? `${stage.title}: ${stage.detail}` : stage.title, style: rows },
            h("span", { style: { alignSelf: "end" } }, stage.below ? null : callout(stage)),
            node(stage, index),
            h("span", { style: { alignSelf: "start" } }, stage.below ? callout(stage) : null)),
          gate && index === stages.length - 2 ? h(Fragment, { key: "gate" }, gateMark) : null,
        ])));
  };

  /** Accordion.tsx, several items (variant "form") in one SettingsGroup card,
   * so they read as Buzz's rows: `items` { id, title, content }; `open`: the
   * ids open at first. */
  const Accordion = ({ label, items = [], open = [] }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-settings-group", "data-layout": "rows", role: "list", "aria-label": label },
      ...items.map((item) => h("div", { key: item.id, role: "listitem", style: { paddingBlock: "var(--space-1)" } },
        h(Disclosure, { title: item.title, defaultOpen: open.includes(item.id) }, item.content))));

  /** A table in Diffs' card frame (as ChangeTable draws its rows): column
   * heads in the caption role, a row per entry, each cell a kit part.
   * `columns`: { key, label, align, width }; `rows`: { id, cells: { [key] } }. */
  const RosterTable = ({ label, columns = [], rows = [] }) =>
    h("div", { "data-buzz-ui": "", role: "region", "aria-label": label, style: { ...card, overflowX: "auto" } },
      h("table", { style: { width: "100%", borderCollapse: "collapse" } },
        h("thead", null, h("tr", null, ...columns.map((col) => h("th", { key: col.key, scope: "col", className: "text-caption text-subtle whitespace-nowrap",
          style: { textAlign: col.align ?? "start", fontWeight: "var(--type-weight-medium)", padding: "var(--space-3) var(--space-4)", borderBottom: "1px solid var(--border-standard)", width: col.width } }, col.label)))),
        h("tbody", null, ...rows.map((row, index) => h("tr", { key: row.id }, ...columns.map((col) => h("td", { key: col.key,
          style: { padding: "var(--space-3) var(--space-4)", verticalAlign: "middle", textAlign: col.align ?? "start", borderTop: index ? "1px solid var(--border-standard)" : undefined, whiteSpace: col.wrap ? "normal" : "nowrap" } },
          row.cells?.[col.key] ?? null)))))));

  /** Diffs' card (bundled/diffs, Diffs.module.css `.card`/`.fileHeader`):
   * the frame around a change. */
  const card = { minWidth: 0, overflow: "hidden", border: "1px solid var(--border-standard)", borderRadius: "var(--radius-control)", background: "var(--surface-panel)", color: "var(--text-standard)" };
  const cardHeader = { display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)", background: "var(--surface-inset)" };
  /** Diffs' insert and delete fills (`--diff-code-insert/delete-background-color`):
   * a tint on the words, never red text (red means broken). */
  const RUN = { added: { background: "var(--affordance-success)", borderRadius: "var(--space-half)", textDecoration: "none" },
    removed: { background: "var(--affordance-danger)", borderRadius: "var(--space-half)", textDecoration: "line-through" } };
  /** A word diff as Diffs draws inserted and deleted code: `runs` of
   * { kind: same | added | removed, text }, under its `label`. */
  const DiffText = ({ label, runs }) =>
    h("figure", { style: { ...card, margin: 0 } },
      label ? h("figcaption", { className: "text-caption text-subtle", style: cardHeader }, label) : null,
      h("p", { className: "m-0 text-body", style: { padding: "var(--space-3)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" } },
        ...runs.map((run, index) => run.kind === "same" ? h(Fragment, { key: index }, run.text)
          : h(Fragment, { key: index },
              h(run.kind === "added" ? "ins" : "del", { style: { ...RUN[run.kind], color: "inherit" } },
                h("span", { className: "sr-only" }, run.kind === "added" ? "Added: " : "Removed: "), run.text),
              // A removed word and its replacement read as two words.
              run.kind === "removed" && runs[index + 1]?.kind === "added" ? " " : null))));

  /** Settings before and after, in Diffs' card: each row its label, Now and
   * After; a changed row's new value carries the insert tint, an unchanged
   * row reads once, quietly. */
  const ChangeTable = ({ rows, now = "Now", after = "After" }) =>
    h("div", { "data-buzz-ui": "", role: "table", "aria-label": "Changes", style: card },
      ...rows.map((row, index) => h("div", { key: index, role: "row", style: { display: "grid", gap: "var(--space-1)", padding: "var(--space-3)", borderTop: index ? "1px solid var(--border-standard)" : undefined } },
        row.label ? h("span", { role: "rowheader", className: "text-caption text-subtle" }, row.label) : null,
        row.changed
          ? h(Fragment, null,
              h("span", { role: "cell", className: "text-body-sm text-subtle", style: { display: "grid", gridTemplateColumns: "3.5rem minmax(0, 1fr)", gap: "var(--space-2)" } },
                h("span", { className: "text-caption" }, now), h("span", { style: { overflowWrap: "anywhere" } }, row.before || "None")),
              h("span", { role: "cell", className: "text-body text-standard", style: { display: "grid", gridTemplateColumns: "3.5rem minmax(0, 1fr)", gap: "var(--space-2)" } },
                h("span", { className: "text-caption text-subtle" }, after), h("span", { style: { overflowWrap: "anywhere" } }, h("mark", { style: { ...RUN.added, color: "inherit" } }, row.after || "None"))))
          : h("span", { role: "cell", className: "text-body-sm text-subtle", style: { overflowWrap: "anywhere" } }, `Unchanged: ${row.after || row.before || "None"}`))));

  /** Before and after images, side by side in Diffs' card. `before`/`after`:
   * data URLs; `loading`: the image is still coming. */
  const MediaPair = ({ before, after, loading = false, label = "The work" }) => {
    const figure = (src, caption) => h("figure", { key: caption, style: { margin: 0, display: "grid", gap: "var(--space-1)", minWidth: 0 } },
      src ? h("img", { src, alt: `${label}: ${caption}`, style: { display: "block", width: "100%", height: "auto", borderRadius: "var(--radius-control)", background: "var(--surface-inset)" } })
        : h("div", { role: "img", "aria-label": `${caption} loading`, style: { aspectRatio: "4 / 3", borderRadius: "var(--radius-control)", background: "var(--surface-inset)" } }),
      h("figcaption", { className: "text-caption text-subtle" }, caption));
    return h("div", { "data-buzz-ui": "", "aria-busy": loading || undefined, style: { ...card, display: "grid", gridTemplateColumns: before ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: "var(--space-3)", padding: "var(--space-3)" } },
      before ? figure(before, "Now") : null, figure(loading ? null : after, before ? "After" : "The new version"));
  };

  /** The bar fixed under a panel's body (Activity's toolbar border, at the
   * bottom): a `status` line, then the actions. `stacked`: a field above.
   * A long status wraps in full and scrolls past a third of the window, so
   * the actions stay on screen. */
  const DecisionBar = ({ status, stacked = false, children }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": "Decision", style: { flex: "0 0 auto", display: "flex", flexDirection: stacked ? "column" : "row", flexWrap: "wrap",
        alignItems: stacked ? "stretch" : "center", justifyContent: "space-between", gap: "var(--space-2) var(--space-3)",
        padding: "var(--space-3) var(--space-panel-inset)", borderTop: "1px solid var(--border-standard)", background: "var(--surface-panel)", boxShadow: "var(--shadow-xs)" } },
      status ? h("div", { "aria-live": "polite", style: { minWidth: 0, flex: stacked ? undefined : "1 1 8rem", maxBlockSize: "min(16rem, 34vh)", overflowY: "auto" } }, status) : null,
      ...(children == null ? [] : [stacked ? h("div", { key: "actions", className: "grid gap-2" }, ...each(children))
        : h("div", { key: "actions", className: "flex flex-wrap items-center gap-2" }, ...each(children))]));

  /** A placeholder in the real layout while it loads (Buzz has no skeleton:
   * inset bars in the place of the lines). `layout`: item | list | board. */
  const Skeleton = ({ layout = "item" }) => {
    const bar = (width, height = "var(--space-3)", key) => h("span", { key, style: { display: "block", width, height, borderRadius: "var(--space-1)", background: "var(--surface-inset)" } });
    if (layout === "board") {
      return h("div", { "data-buzz-ui": "", "aria-busy": true, style: { display: "grid", gridTemplateColumns: "repeat(4, minmax(14rem, 1fr))", gap: "var(--space-3)", padding: "var(--space-4)", overflow: "auto" } },
        h("span", { className: "sr-only", role: "status" }, "Loading"),
        ...[0, 1, 2, 3].map((col) => h("div", { key: col, style: { display: "grid", gap: "var(--space-2)", alignContent: "start", padding: "var(--space-3)", borderRadius: "var(--radius-container)", border: "1px solid var(--border-standard)", background: "var(--surface-inset)" } },
          bar("45%", "var(--space-4)", "h"),
          ...[0, 1, 2].map((row) => h("span", { key: row, style: { display: "grid", gap: "var(--space-2)", padding: "var(--space-3)", borderRadius: "var(--radius-control)", border: "1px solid var(--border-standard)", background: "var(--surface-panel)" } },
            bar(row % 2 ? "75%" : "90%", "var(--space-3)", "t"),
            bar("60%", "var(--space-3)", "s"))))));
    }
    const rows = layout === "list"
      ? [0, 1, 2, 3].map((n) => h("span", { key: n, style: { display: "grid", gap: "var(--space-2)", padding: "var(--space-2) var(--space-control-inset)" } }, bar("40%", "var(--space-3)", "a"), bar(n % 2 ? "70%" : "85%", "var(--space-4)", "b")))
      : [bar("30%", "var(--space-3)", "a"), bar("80%", "var(--space-6)", "b"), h("span", { key: "c", className: "flex flex-wrap items-center gap-2" }, bar("6rem", "var(--space-5)", "c1"), bar("4rem", "var(--space-5)", "c2"), bar("5rem", "var(--space-5)", "c3")), bar("100%", "8rem", "d")];
    return h("div", { "data-buzz-ui": "", "aria-busy": true, style: { display: "grid", gap: "var(--space-4)" } }, h("span", { className: "sr-only", role: "status" }, "Loading"), ...rows);
  };

  /** Checkbox.tsx (Base UI Checkbox.Root) without its label: the row names it. */
  const Checkbox = ({ checked, onCheckedChange, label, disabled, size = "md" }) =>
    h("button", { type: "button", role: "checkbox", "aria-checked": !!checked, "aria-label": label, disabled,
        "data-buzz-ui": "", className: "buzz-checkbox", "data-size": size === "sm" ? "sm" : "md",
        "data-checked": checked ? "" : undefined, "data-disabled": disabled ? "" : undefined,
        onClick: (event) => { event.stopPropagation(); if (!disabled) onCheckedChange(!checked); } },
      checked ? h("span", { "aria-hidden": true, style: { display: "flex" } }, icon(ICON.check, size === "sm" ? 12 : 14)) : null);

  /** Activity's row (MessageListRow, NavigationItem multiline) in a
   * NavigationCard, so a Checkbox can sit beside it without nesting controls:
   * `title` (the sender's place), `subtitle` (the preview's), `meta` (the
   * date's). `picked`/`onPick`: an explicit selection; `quiet`: muted;
   * `chips`: optional quiet metadata chips rendered beneath the subtitle. */
  const SelectRow = ({ title, subtitle, meta, avatar, thumbnail, chips, selected = false, picked, onPick, pickLabel, onOpen, quiet = false }) =>
    h("li", { style: { minWidth: 0, listStyle: "none" } },
      h("div", { "data-buzz-ui": "", "data-navigation-card": "", "data-tone": "default", className: "navigation-card",
          style: { borderRadius: "var(--radius-control)", border: selected ? "1px solid var(--border-prominent)" : "1px solid transparent",
            background: selected ? "var(--surface-panel)" : undefined, boxShadow: selected ? "var(--shadow-xs)" : undefined } },
        h("div", { className: "navigation-card-row" },
          h("button", { type: "button", "data-variant": "row", "data-multiline": "", "data-buzz-ui": "", className: "navigation-item",
              "data-selected": selected ? "" : undefined, "aria-current": selected ? "true" : undefined, onClick: onOpen },
            // MessageListRow's avatar slot (`.rowAvatar`): who made it.
            avatar ? h("span", { style: { display: "grid", flex: "none", width: "var(--space-8)", height: "var(--space-8)", placeItems: "center", alignSelf: "flex-start", marginBlockStart: "var(--space-row-gap)" } }, avatar) : null,
            h("span", { className: "navigation-item-label" },
              h("span", { style: { display: "flex", flexDirection: "column", gap: "var(--space-1)", minWidth: 0, whiteSpace: "normal", paddingBlock: "var(--space-row-gap)" } },
                h("span", { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "var(--space-1) var(--space-control-inset)" } },
                  h("strong", { className: `text-label-sm ${quiet ? "text-subtle" : "text-standard"}`, style: { minWidth: 0, overflowWrap: "anywhere" } }, title),
                  meta ? h("span", { className: "text-caption text-subtle tabular-nums", style: { flex: "0 0 auto" } }, meta) : null),
                subtitle ? h("span", { className: "text-body-sm text-subtle", style: { maxInlineSize: "64ch", overflow: "hidden", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" } }, subtitle) : null,
                chips?.length ? h("span", { className: "flex flex-wrap items-center gap-1", style: { marginBlockStart: "var(--space-half)" } },
                  ...chips.map((chip, index) => h(Chip, { key: chip.label ?? index, label: chip.label, glyph: chip.glyph, tone: chip.tone }))) : null,
                thumbnail ? h("img", { src: thumbnail, alt: "", style: { display: "block", width: "100%", maxHeight: "5rem", objectFit: "cover", objectPosition: "top", borderRadius: "var(--radius-control)", border: "1px solid var(--border-standard)", marginBlockStart: "var(--space-1)" } }) : null))),
          onPick ? h("span", { style: { order: -1, flex: "none", display: "grid", placeItems: "center", paddingBlock: "calc(var(--space-row-gap) + var(--space-half))", paddingInlineStart: "var(--space-control-inset)" } },
            h(Checkbox, { checked: !!picked, onCheckedChange: onPick, label: pickLabel ?? (typeof title === "string" ? `Select ${title}` : "Select") })) : null)));

  /** A titled list of rows (Activity's list): `label`, a quiet `count` pill,
   * optional `spaced`, and optional `tone` ("attention" tints the dot and count softly amber). */
  const ListGroup = ({ label, count, spaced = false, tone, children }) =>
    h("section", { "data-buzz-ui": "", style: { display: "grid", gap: spaced ? "var(--space-2)" : "var(--space-1h)", minWidth: 0 } },
      label ? h("h3", { className: "text-caption text-subtle", style: { margin: 0, padding: "0 var(--space-control-inset)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)", fontWeight: "var(--type-weight-medium)" } },
        h("span", { style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1h)", minWidth: 0 } },
          tone === "attention" ? h("span", { "aria-hidden": true, style: { flex: "none", width: "var(--space-2)", height: "var(--space-2)", borderRadius: "var(--radius-pill)", background: "var(--icon-categorical-amber)" } }) : null,
          h("span", null, label)),
        count ? h("span", { className: "text-caption tabular-nums", style: { padding: "0 var(--space-1h)", borderRadius: "var(--radius-pill)",
          background: tone === "attention" ? "var(--surface-categorical-amber)" : "var(--surface-panel)",
          color: tone === "attention" ? "var(--text-categorical-amber)" : "var(--text-subtle)",
          border: tone === "attention" ? undefined : "1px solid var(--border-standard)" } }, String(count)) : null) : null,
      h("ul", { role: "list", style: { margin: 0, padding: 0, display: "grid", gap: spaced ? "0.625rem" : "var(--space-1)" } }, ...each(children)));

  /** Activity's workspace: the list pane beside the preview (Inbox.module.css
   * `.workspace`, `.listPane`, `.scroll`). Too narrow for both, the preview
   * takes the space while it shows something. `listFooter` sits pinned at the
   * bottom of the queue rail (e.g. keyboard shortcuts). */
  const Split = ({ label, list, listHeader, listFooter, detail, showing = false }) => {
    const box = React.useRef(null);
    const [narrow, setNarrow] = React.useState(false);
    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node || typeof ResizeObserver !== "function") return undefined;
      const watch = new ResizeObserver(() => setNarrow(node.clientWidth < 720));
      watch.observe(node);
      return () => watch.disconnect();
    }, []);
    const pane = { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 };
    return h("div", { ref: box, "data-buzz-ui": "", style: { display: "flex", flex: 1, minWidth: 0, minHeight: 0 } },
      narrow && showing ? null : h("div", { role: "region", "aria-label": label, style: { ...pane, flex: narrow ? 1 : "0 0 min(26rem, 40%)", background: "var(--surface-inset)", borderRight: narrow ? undefined : "1px solid var(--border-standard)" } },
        // `listHeader` (the list's filters) stays put while the list scrolls under it.
        listHeader ? h("div", { style: { flex: "0 0 auto", padding: "var(--space-3) var(--space-3) var(--space-2)", borderBottom: "1px solid var(--border-standard)", background: "var(--surface-panel)" } }, listHeader) : null,
        h("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-3) var(--space-2) var(--space-panel-inset)" } }, list),
        listFooter ? h("div", { style: { flex: "0 0 auto", padding: "var(--space-2) var(--space-3)", borderTop: "1px solid var(--border-standard)", background: "var(--surface-panel)" } }, listFooter) : null),
      narrow && !showing ? null : h("div", { style: { ...pane, flex: 1, background: "var(--surface-panel)" } }, typeof detail === "function" ? detail(narrow) : detail));
  };

  /** Avatar.tsx at a row's size: a picture, or its name's first letter.
   * `shape` squircle for an agent, circle for a person. */
  const Avatar = ({ name, picture, size = "small", shape = "circle", label }) => {
    const [failed, setFailed] = React.useState(false);
    const letter = (Array.from(String(name ?? "").trim())[0] ?? "?").toUpperCase();
    const dim = one(VARIANTS.Avatar.size, size);
    return h("span", { className: "buzz-avatar-status", "data-size": dim, "data-shape": shape === "squircle" ? "squircle" : "circle" },
      h("span", { "data-buzz-ui": "", className: "buzz-avatar", "data-size": dim, "data-avatar-shape": shape === "squircle" ? "squircle" : "circle", "data-fallback-surface": "subtle",
          role: label ? "img" : undefined, "aria-label": label, "aria-hidden": label ? undefined : true },
        picture && !failed
          ? h("img", { src: picture, alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", "data-loaded": "true", onError: () => setFailed(true) })
          : h("span", { "data-avatar-fallback": "", "aria-hidden": true }, letter)));
  };
  /** Who made something and what set it off, as Buzz writes a message's
   * author line: the maker's Avatar and name (and the app they used), then
   * the origin with its mark. `onOrigin` makes the origin open its thread. */
  const Byline = ({ avatar, name, badge, detail, origin, originGlyph, onOrigin }) =>
    h("div", { "data-buzz-ui": "", style: { display: "grid", gap: "var(--space-1)", minWidth: 0 } },
      h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } },
        avatar ?? null,
        h("span", { className: "text-label-sm text-standard", style: { minWidth: 0, overflowWrap: "anywhere" } }, name),
        // Badge.tsx (tone success): a fact Black 4 checked, not one the agent reported.
        badge ? h("span", { "data-buzz-ui": "", className: "buzz-badge", "data-size": "xs", "data-tone": "success" }, badge) : null,
        detail ? h("span", { className: "text-caption text-subtle", style: { minWidth: 0, overflowWrap: "anywhere" } }, detail) : null),
      origin ? (onOrigin
        ? h("span", null, h(Button, { variant: "link", size: "text", onClick: onOrigin }, h(Fragment, null, originGlyph && ICON[originGlyph] ? icon(ICON[originGlyph], 12, { style: { marginInlineEnd: "var(--space-1)", verticalAlign: "-1px" } }) : null, origin)))
        : h("span", { className: "flex items-center gap-1 text-caption text-subtle" }, originGlyph && ICON[originGlyph] ? icon(ICON[originGlyph], 12) : null, origin)) : null);
  /** The work, big: a frame that takes the panel's height (Diffs' card,
   * `.preview`), with its Now / After toggle at the top. The live work area is
   * sized by the article's grid. Buzz places the native browser using its
   * measured bounds, regardless of any DOM overflow clipping. */
  const Canvas = ({ label, toolbar, fit = false, compact = false, children }) =>
    h("figure", { "aria-label": label, style: { ...card, borderRadius: "var(--radius-container)", boxShadow: "var(--shadow-xs)", margin: 0, position: "relative", display: "flex", flexDirection: "column", flex: compact ? "0 0 auto" : "1 1 auto", minHeight: fit ? 0 : compact ? "14rem" : "min(34rem, 64vh)", maxHeight: compact ? "26rem" : undefined } },
      toolbar ? h("div", { style: { ...cardHeader, justifyContent: "space-between", borderBottom: "1px solid var(--border-standard)" } }, ...each(toolbar)) : null,
      h("div", { style: { flex: 1, minHeight: 0, display: "flex", alignItems: "stretch", justifyContent: "center", overflow: "auto", background: "var(--surface-inset)" } }, ...each(children)));
  /** Layers in the canvas, each filling it, the last on top (a live page over its capture). */
  const Layers = ({ children }) =>
    h("div", { style: { position: "relative", flex: 1, display: "grid", minHeight: 0 } },
      ...each(children).filter(Boolean).map((child, index) => h("div", { key: index, style: { gridArea: "1 / 1", display: "flex", minHeight: 0, overflow: "hidden" } }, child)));
  /** A picture of the work filling the canvas (an image, or the platform's capture of a page). */
  const CanvasImage = ({ src, alt }) => src
    ? h("img", { src, alt, style: { display: "block", maxWidth: "100%", maxHeight: "100%", objectFit: "contain", margin: "auto" } })
    : h("div", { role: "img", "aria-label": `${alt} loading`, "aria-busy": true, style: { flex: 1, background: "var(--surface-inset)" } });
  /** A quiet line of short values (the stake, the facts), wrapped in full:
   * the mark stays beside its first line. */
  const QuietLine = ({ glyph, children }) =>
    h("p", { className: "m-0 text-caption text-subtle", style: { display: "flex", gap: "var(--space-1)", alignItems: "baseline", minWidth: 0 } },
      glyph && ICON[glyph] ? icon(ICON[glyph], 12, { style: { flex: "none", alignSelf: "flex-start", marginBlockStart: "0.125rem" } }) : null,
      h("span", { style: { minWidth: 0, overflowWrap: "anywhere" } }, children));
  /** What approving permits, in full. */
  const Permits = (text) => h("p", { className: "m-0 text-body-sm text-standard", style: { overflowWrap: "anywhere" } }, text);
  /** The heading and details scroll within their rows when live work fills
   * the panel. The browser itself scrolls within the space between them. */
  const Article = ({ label, heading, details, fit = false, children }) =>
    h("article", { "aria-label": label, style: fit
        ? { display: "grid", gridTemplateRows: "fit-content(25%) minmax(0, 1fr) fit-content(25%)", gap: "var(--space-3)", flex: 1, minHeight: 0 }
        : { display: "flex", flexDirection: "column", gap: "var(--space-3)", flex: "1 0 auto", minHeight: "100%" } },
      fit ? h("div", { style: { overflow: "auto" } }, heading) : heading, ...each(children),
      fit ? h("div", { style: { overflow: "auto" } }, details) : details);
  /** The question, in full, the heading of the item. */
  const Question = (text) => h("h2", { className: "m-0 text-heading text-standard", style: { overflowWrap: "anywhere", textWrap: "balance" } }, text);

  /** The finished work as a page, in Diffs' card (`.preview`: a bounded,
   * scrolling frame) with an embedded view inside. */
  const Frame = ({ label, children }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": label, style: { ...card, display: "flex", height: "min(28rem, 60vh)", minHeight: "16rem" } }, ...each(children));
  /** A full-sized, Buzz-native decision card inside a conversation message:
   * header strip on inset surface, bold work body, and an inline DecisionBar. */
  const DecisionCard = ({ label, header, footer, children }) =>
    h("article", { "data-buzz-ui": "", "aria-label": label, style: { minWidth: 0, width: "100%", overflow: "hidden", border: "1px solid var(--border-standard)",
        borderRadius: "var(--radius-container)", background: "var(--surface-panel)", color: "var(--text-standard)", boxShadow: "var(--shadow-sm)", display: "flex", flexDirection: "column" } },
      header ? h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2) var(--space-3)",
        padding: "var(--space-3) var(--space-panel-inset)", background: "var(--surface-inset)", borderBottom: "1px solid var(--border-standard)" } }, ...each(header)) : null,
      h("div", { style: { display: "flex", flexDirection: "column", gap: "var(--space-3)", padding: "var(--space-4) var(--space-panel-inset)", minWidth: 0 } }, ...each(children)),
      footer ?? null);
  /** A message's card (Diffs' DiffMessage card): a quiet frame around rows. */
  const MessageCard = ({ label, children }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": label, style: { ...card, width: "100%", display: "grid" } }, ...each(children));
  /** One row in a message's card: the question, its live state, Open or custom actions. */
  /** A table cell's identity: the avatar held beside its lines (as MessageRow lays out its avatar), never wrapped above them. */
  const AvatarCell = ({ avatar, children }) =>
    h("div", { style: { display: "flex", alignItems: "flex-start", gap: "var(--space-2)", minWidth: 0 } },
      avatar ? h("span", { style: { flex: "none", display: "grid" } }, avatar) : null,
      h("span", { style: { display: "grid", gap: "var(--space-1)", minWidth: 0, flex: 1 } }, ...each(children)));
  const MessageRow = ({ title, subtitle, avatar, thumbnail, loading = false, onOpen, openLabel = "Open", onActivate, activateLabel, actions }) => {
    const media = thumbnail ? h("img", { src: thumbnail, alt: "", style: { width: "4.5rem", height: "3.25rem", objectFit: "cover", objectPosition: "top", flex: "none", borderRadius: "var(--radius-control)", border: "1px solid var(--border-standard)" } })
      : avatar ? h("span", { style: { flex: "none", display: "grid" } }, avatar) : null;
    const copy = h("span", { style: { display: "grid", gap: "var(--space-1)", minWidth: 0, flex: 1 } },
      h("span", { className: "text-label-sm text-standard", style: { overflowWrap: "anywhere" } }, title),
      loading ? h("span", { style: { display: "block", width: "40%", height: "var(--space-3)", borderRadius: "var(--space-1)", background: "var(--surface-inset)" } })
        : subtitle ? h("span", { className: "text-caption text-subtle" }, subtitle) : null);
    const body = onActivate
      ? h("button", { type: "button", "aria-expanded": false, "aria-label": activateLabel, onClick: onActivate,
          style: { display: "flex", alignItems: "center", gap: "var(--space-3)", minWidth: 0, flex: "1 1 12rem", padding: 0, border: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" } },
          media, copy)
      : h("span", { style: { display: "flex", alignItems: "center", gap: "var(--space-3)", minWidth: 0, flex: "1 1 12rem" } }, media, copy);
    return h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2) var(--space-3)", padding: "var(--space-2) var(--space-3)", minWidth: 0 } },
      body,
      actions ? h("span", { className: "flex flex-wrap items-center gap-2", style: { flex: "none" } }, ...each(actions))
        : onOpen ? h(Button, { size: "sm", variant: "outline", onClick: onOpen }, openLabel) : null);
  };

  // Text, in the roles Buzz's pages write.
  const Title = (text, props = {}) => h("h2", { ...props, className: "text-heading" }, text);
  const Heading = (text) => h("h3", { className: "text-label" }, text);
  const Paragraph = (text) => h("p", { className: "m-0 text-body" }, text);
  const Caption = (text) => h("span", { className: "text-caption text-subtle" }, text);
  /** A row's emphasised line (Activity's sender). */
  const Strong = (text) => h("span", { className: "text-label-sm text-standard" }, text);
  /** Lines stacked inside a row's label. */
  const Lines = (...lines) => h("span", { className: "grid gap-1" }, ...lines);
  /** A status or alert line, as Builderlab's sign-in writes it. */
  const Line = (text, { role, id, danger = false } = {}) => h("p", { role, id, className: danger ? "m-0 text-body-sm text-danger" : "m-0 text-body-sm text-secondary" }, text);
  /** Pre-formatted text (the file viewer's). */
  const Pre = (text) => h("pre", { style: { margin: 0, fontFamily: "var(--font-mono)", fontSize: "var(--text-mono)", lineHeight: "var(--text-mono--line-height)",
    whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "18rem", overflow: "auto" } }, text);

  // ---- Agents: Buzz's Agents page (src/bundled/agents), drawn with Buzz's own
  // rules copied under the kit's names (see kit/copy.mjs) ----
  // ---- copied from Buzz by kit/copy.mjs; the canary checks it; never edit it here ----
  const COPIED_FROM = "v1.0.12-preview.5-98-g8be3bc7c5";
  const COPIED = [
   {
    "file": "src/bundled/agents/AgentCard.module.css",
    "prefix": "card",
    "rules": [
     ".grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));\n  gap: var(--space-2);\n  outline: none;\n  position: relative;\n}",
     ".slot {\n  display: grid;\n  min-width: 0;\n}",
     ".card {\n  position: relative;\n  isolation: isolate;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: var(--space-3);\n  min-width: 0;\n  min-height: 15.25rem;\n  padding: var(--space-8) var(--space-3) var(--space-4);\n  border: 1px solid transparent;\n  border-radius: var(--radius-container);\n  \n  background: var(--interaction-fill);\n  text-align: center;\n  user-select: none;\n}",
     ".agentCard {\n  --profile-backdrop-mask: linear-gradient(to bottom, black, 25%, transparent);\n  --profile-backdrop-filter: blur(40px) saturate(4);\n  --profile-backdrop-scale: 2;\n  --profile-backdrop-opacity: 0.64;\n  \n  --profile-backdrop-duration: 0s;\n  gap: var(--space-6);\n  border: 0;\n  justify-content: flex-end;\n  padding: calc(var(--space-8) * 2 + var(--space-2)) var(--space-6)\n    var(--space-6);\n}",
     ".identity {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: var(--space-2);\n  min-width: 0;\n  max-width: 100%;\n}",
     ".card:is([role=\"option\"], [role=\"gridcell\"]) {\n  cursor: pointer;\n}",
     ".card:is([aria-selected=\"true\"], [data-selected=\"true\"]) {\n  border-color: var(--border-prominent);\n  box-shadow: var(--shadow-sm);\n}",
     ".agentCard:is([aria-selected=\"true\"], [data-selected=\"true\"]) {\n  --profile-backdrop-opacity: 0.76;\n  box-shadow:\n    inset 0 0 0 1px var(--border-prominent),\n    var(--shadow-sm);\n}",
     "@media (forced-colors: active) {\n.agentCard:is([aria-selected=\"true\"], [data-selected=\"true\"]) {\n    outline: 2px solid Highlight;\n    outline-offset: -2px;\n  }\n}",
     "html[data-keyboard-navigation] .card:focus-visible {\n  outline: 2px solid var(--border-focus);\n  outline-offset: 2px;\n}",
     ".portrait {\n  display: grid;\n  place-items: center;\n  flex-shrink: 0;\n  width: clamp(4rem, 16cqw, 8rem);\n  height: clamp(4rem, 16cqw, 8rem);\n}",
     ".portrait > [class~=\"buzz-avatar-status\"] {\n  width: 75%;\n  height: 75%;\n}",
     ".card[data-unavailable] .portrait {\n  opacity: 0.5;\n}",
     ".portrait > :is(img, video) {\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n}",
     ".name {\n  \n  margin-block: calc(-1 * var(--space-2)) var(--space-2);\n  max-width: 100%;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}",
     ".identity .name {\n  margin-block: 0;\n}",
     ".agentCard\n.portrait:has(\n  >  [class~=\"buzz-avatar-status\"]\n) {\n  width: clamp(3rem, 12cqw, 6rem);\n  height: clamp(3rem, 12cqw, 6rem);\n}",
     ".agentCard .portrait > [class~=\"buzz-avatar-status\"] {\n  width: 100%;\n  height: 100%;\n}",
     ".detail {\n  display: flex;\n  align-items: center;\n  gap: var(--space-1);\n  max-width: 100%;\n  color: var(--text-secondary);\n  font-size: var(--text-body-sm-size, 0.8125rem);\n}",
     ".agentCard .detail {\n  min-height: var(--space-6);\n}",
     ".detailText {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}",
     ".actions {\n  --interaction-fill: var(--interaction-selected);\n  --interaction-hover: var(--interaction-pressed);\n  max-width: 100%;\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: center;\n  gap: var(--space-2);\n}",
     "@media (max-width: 560px) {\n.grid {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n  }\n}",
     "@media (max-width: 360px) {\n.grid {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}",
     ".menu {\n  position: absolute;\n  top: var(--space-2);\n  right: var(--space-2);\n}",
     ".bestie {\n  position: absolute;\n  top: var(--space-2);\n  left: var(--space-2);\n  pointer-events: none;\n}"
    ]
   },
   {
    "file": "src/bundled/agents/AgentsPage.module.css",
    "prefix": "page",
    "rules": [
     ".browse {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  height: 100%;\n  min-height: 0;\n}",
     ".browse[data-side] {\n  grid-template-columns: minmax(0, 1fr) minmax(\n      20rem,\n      var(--secondary-panel-width, 28rem)\n    );\n}",
     ".main {\n  container-type: inline-size;\n  min-width: 0;\n  min-height: 0;\n}",
     ".inventory {\n  height: 100%;\n  min-height: 0;\n  overflow: auto;\n}",
     ".build {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  min-height: 0;\n  min-width: 0;\n}",
     ".detailsScroll {\n  --profile-content-inset: var(--space-5);\n  --agent-footer-height: 0px;\n  flex: 1;\n  min-height: 0;\n  overflow: auto;\n  display: flex;\n  flex-direction: column;\n  gap: var(--space-4);\n  padding: var(--space-5) var(--profile-content-inset);\n  padding-block-end: calc(var(--space-5) + var(--agent-footer-height));\n  scroll-padding-block-end: calc(var(--space-5) + var(--agent-footer-height));\n}",
     "@media (max-width: 30rem) {\n.detailsScroll {\n    --profile-content-inset: var(--space-2);\n  }\n}",
     ".identityPortrait {\n  position: relative;\n  width: min(8rem, 100%);\n  aspect-ratio: 1;\n}",
     ".identityCard > :is([aria-hidden=\"true\"], .identityPortrait) {\n  filter: grayscale(var(--agent-artwork-grayscale, 0));\n}",
     ".identityCard > .identityPortrait {\n  filter: grayscale(var(--agent-artwork-grayscale, 0))\n    blur(var(--agent-artwork-blur, 0px));\n  \n  scale: var(--agent-artwork-scale, 1);\n  opacity: var(--agent-artwork-opacity, 1);\n}",
     ".work {\n  min-width: 0;\n}",
     "@media (max-width: 52rem) {\n.browse[data-side] {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}",
     ".content {\n  display: flex;\n  flex-direction: column;\n  gap: var(--space-6);\n  width: 100%;\n  max-width: 48rem;\n  margin-inline: auto;\n  padding: clamp(var(--space-4), 6vh, calc(var(--space-16) + var(--space-4)))\n    var(--space-6) var(--space-8);\n}",
     ".nameActions {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: var(--space-2);\n  width: 12rem;\n  max-width: 100%;\n}",
     ".identityName {\n  position: relative;\n  width: 100%;\n}",
     ".nameEditor {\n  position: absolute;\n  inset: 0;\n  display: flex;\n  align-items: center;\n  text-align: center;\n}"
    ]
   },
   {
    "file": "src/features/profiles/ProfileHero.module.css",
    "prefix": "hero",
    "rules": [
     ".hero {\n  --profile-backdrop-mask: linear-gradient(to bottom, black, 25%, transparent);\n  position: relative;\n  isolation: isolate;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: var(--space-4);\n  min-width: 0;\n  padding: calc(var(--space-8) + var(--space-4)) var(--space-4);\n  border-radius: var(--radius-container);\n  background: var(--surface-panel);\n}",
     ".actions {\n  --interaction-fill: var(--interaction-selected);\n  --interaction-hover: var(--interaction-pressed);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-wrap: wrap;\n  gap: var(--space-2);\n}",
     ".avatarBackdrop {\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  overflow: hidden;\n  border-radius: inherit;\n  pointer-events: none;\n  mask-image: var(--profile-backdrop-mask, none);\n}",
     ".avatarBackdropImage {\n  width: 100%;\n  height: 100%;\n  background-size: cover;\n  background-position: center;\n  filter: var(\n    --profile-backdrop-filter,\n    blur(var(--profile-backdrop-blur, 40px))\n      saturate(var(--profile-backdrop-saturation, 4))\n  );\n  transform: scale(var(--profile-backdrop-scale, 2));\n  opacity: var(--profile-backdrop-opacity, 0.64);\n  transition:\n    opacity var(--profile-backdrop-duration, 0s) var(--easing-state),\n    transform var(--profile-backdrop-duration, 0s) var(--easing-enter);\n}",
     "@media (prefers-reduced-transparency: reduce), (forced-colors: active) {\n.avatarBackdrop {\n    display: none;\n  }\n}",
     ".panelHero {\n  margin-inline: calc(\n    var(--space-1) -\n    var(--profile-content-inset, var(--space-5))\n  );\n}",
     ".panelHero:first-child {\n  margin-top: calc(var(--space-1) - var(--space-5));\n}",
     ".hero :is(h2, h3) {\n  text-wrap: balance;\n}"
    ]
   },
   {
    "file": "src/features/panels/Panels.module.css",
    "prefix": "panels",
    "rules": [
     ".workspace {\n  background: var(--surface-panel);\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n  height: 100%;\n}",
     ".workspace > header {\n  flex-wrap: nowrap;\n  flex-shrink: 0;\n}",
     ".workspaceBody {\n  display: grid;\n  flex: 1;\n  min-height: 0;\n  min-width: 0;\n}",
     ".workspacePane {\n  display: grid;\n  grid-area: 1 / 1;\n  min-height: 0;\n  min-width: 0;\n}",
     ".workspaceBody {\n  --workspace-push-duration: 300ms;\n  --workspace-push-easing: cubic-bezier(0.2, 0, 0, 1);\n}"
    ]
   },
   {
    "file": "src/bundled/watching/sonar.css",
    "prefix": "sonar",
    "rules": [
     ".attention-sonar-ring {\n  position: absolute;\n  border: 1px solid currentColor;\n  border-radius: 50%;\n  opacity: var(--sonar-ring-opacity);\n}"
    ]
   }
  ];
  const AVATARS = [{"id":"buzzies-1","label":"Buzzies 1","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-1.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-1.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-1.mp4"},
    {"id":"buzzies-2","label":"Buzzies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-2.mp4"},
    {"id":"buzzies-3","label":"Buzzies 3","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-3.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-3.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-3.mp4"},
    {"id":"buzzies-4","label":"Buzzies 4","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-4.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-4.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-4.mp4"},
    {"id":"buzzies-5","label":"Buzzies 5","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-5.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-5.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-5.mp4"},
    {"id":"buzzies-6","label":"Buzzies 6","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-6.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-6.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-6.mp4"},
    {"id":"buzzies-7","label":"Buzzies 7","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-7.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-7.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-7.mp4"},
    {"id":"buzzies-8","label":"Buzzies 8","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-8.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-8.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-8.mp4"},
    {"id":"buzzies-9","label":"Buzzies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-9.mp4"},
    {"id":"buzzies-10","label":"Buzzies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-10.mp4"},
    {"id":"buzzies-11","label":"Buzzies 11","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-11.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-11.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-11.mp4"},
    {"id":"buzzies-12","label":"Buzzies 12","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-12.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-12.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-12.mp4"},
    {"id":"buzzies-13","label":"Buzzies 13","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-13.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-13.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-13.mp4"},
    {"id":"buzzies-14","label":"Buzzies 14","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-14.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-14.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-14.mp4"},
    {"id":"buzzies-15","label":"Buzzies 15","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-15.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-15.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-15.mp4"},
    {"id":"buzzies-16","label":"Buzzies 16","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-16.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-16.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-16.mp4"},
    {"id":"buzzies-17","label":"Buzzies 17","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-17.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-17.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-17.mp4"},
    {"id":"buzzies-18","label":"Buzzies 18","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-18.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-18.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-18.mp4"},
    {"id":"buzzies-19","label":"Buzzies 19","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-19.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-19.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-19.mp4"},
    {"id":"buzzies-20","label":"Buzzies 20","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-20.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-20.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-20.mp4"},
    {"id":"buzzies-21","label":"Buzzies 21","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-21.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-21.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-21.mp4"},
    {"id":"buzzies-22","label":"Buzzies 22","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-22.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-22.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-22.mp4"},
    {"id":"buzzies-23","label":"Buzzies 23","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-23.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-23.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-23.mp4"},
    {"id":"buzzies-24","label":"Buzzies 24","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-24.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-24.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-24.mp4"},
    {"id":"buzzies-25","label":"Buzzies 25","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-25.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-25.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-25.mp4"},
    {"id":"buzzies-26","label":"Buzzies 26","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-26.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-26.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-26.mp4"},
    {"id":"buzzies-27","label":"Buzzies 27","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-27.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-27.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-27.mp4"},
    {"id":"buzzies-28","label":"Buzzies 28","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-28.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-28.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-28.mp4"},
    {"id":"buzzies-32","label":"Buzzies 32","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-32.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-32.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-32.mp4"},
    {"id":"buzzies-33","label":"Buzzies 33","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-33.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-33.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-33.mp4"},
    {"id":"fuzzies-1","label":"Fuzzies 1","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-1.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-1.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-1.mp4"},
    {"id":"fuzzies-2","label":"Fuzzies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-2.mp4"},
    {"id":"fuzzies-3","label":"Fuzzies 3","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-3.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-3.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-3.mp4"},
    {"id":"fuzzies-4","label":"Fuzzies 4","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-4.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-4.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-4.mp4"},
    {"id":"fuzzies-5","label":"Fuzzies 5","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-5.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-5.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-5.mp4"},
    {"id":"fuzzies-6","label":"Fuzzies 6","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-6.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-6.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-6.mp4"},
    {"id":"fuzzies-7","label":"Fuzzies 7","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-7.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-7.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-7.mp4"},
    {"id":"fuzzies-8","label":"Fuzzies 8","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-8.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-8.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-8.mp4"},
    {"id":"fuzzies-9","label":"Fuzzies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-9.mp4"},
    {"id":"fuzzies-10","label":"Fuzzies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-10.mp4"},
    {"id":"fuzzies-11","label":"Fuzzies 11","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-11.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-11.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-11.mp4"},
    {"id":"fuzzies-12","label":"Fuzzies 12","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-12.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-12.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-12.mp4"},
    {"id":"fuzzies-13","label":"Fuzzies 13","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-13.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-13.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-13.mp4"},
    {"id":"fuzzies-14","label":"Fuzzies 14","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-14.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-14.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-14.mp4"},
    {"id":"fuzzies-15","label":"Fuzzies 15","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-15.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-15.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-15.mp4"},
    {"id":"fuzzies-16","label":"Fuzzies 16","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-16.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-16.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-16.mp4"},
    {"id":"fuzzies-17","label":"Fuzzies 17","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-17.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-17.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-17.mp4"},
    {"id":"fuzzies-18","label":"Fuzzies 18","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-18.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-18.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-18.mp4"},
    {"id":"fuzzies-19","label":"Fuzzies 19","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-19.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-19.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-19.mp4"},
    {"id":"gloopies-1","label":"Gloopies 1","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-1.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-1.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-1.mp4"},
    {"id":"gloopies-2","label":"Gloopies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-2.mp4"},
    {"id":"gloopies-3","label":"Gloopies 3","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-3.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-3.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-3.mp4"},
    {"id":"gloopies-4","label":"Gloopies 4","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-4.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-4.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-4.mp4"},
    {"id":"gloopies-5","label":"Gloopies 5","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-5.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-5.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-5.mp4"},
    {"id":"gloopies-6","label":"Gloopies 6","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-6.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-6.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-6.mp4"},
    {"id":"gloopies-7","label":"Gloopies 7","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-7.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-7.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-7.mp4"},
    {"id":"gloopies-8","label":"Gloopies 8","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-8.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-8.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-8.mp4"},
    {"id":"gloopies-9","label":"Gloopies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-9.mp4"},
    {"id":"gloopies-10","label":"Gloopies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-10.mp4"},
    {"id":"gloopies-11","label":"Gloopies 11","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-11.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-11.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-11.mp4"},
    {"id":"gloopies-12","label":"Gloopies 12","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-12.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-12.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-12.mp4"},
    {"id":"gloopies-13","label":"Gloopies 13","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-13.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-13.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-13.mp4"},
    {"id":"gloopies-14","label":"Gloopies 14","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-14.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-14.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-14.mp4"},
    {"id":"gloopies-15","label":"Gloopies 15","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-15.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-15.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-15.mp4"},
    {"id":"gloopies-16","label":"Gloopies 16","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-16.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-16.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-16.mp4"},
    {"id":"gloopies-17","label":"Gloopies 17","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-17.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-17.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-17.mp4"},
    {"id":"gloopies-18","label":"Gloopies 18","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-18.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-18.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-18.mp4"},
    {"id":"gloopies-19","label":"Gloopies 19","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-19.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-19.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-19.mp4"},
    {"id":"gloopies-20","label":"Gloopies 20","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-20.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-20.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-20.mp4"},
    {"id":"gloopies-21","label":"Gloopies 21","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-21.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-21.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-21.mp4"},
    {"id":"gloopies-22","label":"Gloopies 22","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-22.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-22.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-22.mp4"},
    {"id":"gloopies-23","label":"Gloopies 23","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-23.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-23.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-23.mp4"},
    {"id":"pollies-2","label":"Figgies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-2.mp4"},
    {"id":"pollies-9","label":"Figgies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-9.mp4"},
    {"id":"pollies-10","label":"Figgies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-10.mp4"},
    {"id":"pollies-21","label":"Figgies 21","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-21.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-21.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-21.mp4"},
    {"id":"pollies-23","label":"Figgies 23","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-23.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-23.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-23.mp4"},
    {"id":"pollies-24","label":"Figgies 24","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-24.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-24.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-24.mp4"},
    {"id":"pollies-25","label":"Figgies 25","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-25.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-25.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-25.mp4"}];
  // ---- end copied from Buzz ----
  /** The kit's name for a copied Buzz class: `copied("card", "agentCard")`. */
  const copied = (prefix, ...names) => names.map((name) => `b4copy-${prefix}-${name}`).join(" ");
  const renameSelectors = (prefix, selectors) => selectors.replace(/\.([a-zA-Z][\w-]*)/g, (match, name) => (name.startsWith("buzz") ? match : `.${copied(prefix, name)}`));
  const renameRule = (prefix, rule) => (rule.startsWith("@")
    ? rule.replace(/^([^{]*\{)([\s\S]*)\}$/, (match, head, body) => head + body.replace(/(^|\})([^{}]+)\{/g, (inner, end, selectors) => end + renameSelectors(prefix, selectors) + "{") + "}")
    : rule.replace(/^[^{]+/, (selectors) => renameSelectors(prefix, selectors)));
  const COPIED_CSS = COPIED.map((file) => file.rules.map((rule) => renameRule(file.prefix, rule)).join("\n")).join("\n");
  /** The copied rules, once per page that draws agent parts. */
  // AgentBrowse owns its split pane. Preserve the divider on Buzz releases
  // whose native profile panel now draws the border in a different component.
  const agentPaneCss = `
.b4copy-page-side { position: relative; min-height: 0; min-width: 0; border-inline-start: 1px solid var(--border-standard); }
@media (max-width: 52rem) { .b4copy-page-side { border-inline-start: 0; } }
`;
  const CopiedStyles = () => h("style", null, COPIED_CSS + agentPaneCss);

  const appleWebKit = () => typeof navigator !== "undefined" && /^(Mac|iPhone|iPad|iPod)/.test(navigator.platform ?? "")
    && /AppleWebKit/.test(navigator.userAgent ?? "") && !/Chrome|Chromium|Edg/.test(navigator.userAgent ?? "");
  const stillMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Buzz's avatar pack for a picture (its poster URL), if it is one. */
  const packOf = (picture) => AVATARS.find((avatar) => avatar.url === String(picture ?? "").split("#", 1)[0]);

  /** Avatar.tsx, size "fill", squircle: a picture, or its name's first letter. */
  const AvatarImage = ({ name, picture }) => {
    const [failed, setFailed] = React.useState(false);
    const letter = (Array.from(String(name ?? "").trim())[0] ?? "?").toUpperCase();
    return h("span", { className: "buzz-avatar-status", "data-size": "fill", "data-shape": "squircle" },
      h("span", { "data-buzz-ui": "", className: "buzz-avatar", "data-size": "fill", "data-avatar-shape": "squircle", "data-fallback-surface": "subtle", "aria-hidden": true },
        picture && !failed
          ? h("img", { src: picture, alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", "data-loaded": "true", onError: () => setFailed(true) })
          : h("span", { "data-avatar-fallback": "", "aria-hidden": true }, letter)));
  };
  /** AgentPortrait: a pack avatar plays its animation (PackedAgentAvatar),
   * any other picture shows still. `cover` fills a backdrop. */
  const AgentPortrait = ({ name, picture, cover = false }) => {
    const pack = packOf(picture);
    if (!pack) return h(AvatarImage, { name, picture });
    const fit = { width: "100%", height: "100%", objectFit: cover ? "cover" : "contain" };
    if (!pack.webm || stillMotion()) return h("img", { src: pack.url, alt: cover ? "" : pack.label, style: fit });
    const sources = [h("source", { key: "webm", type: "video/webm", src: pack.webm })];
    if (pack.hevc) sources[appleWebKit() ? "unshift" : "push"](h("source", { key: "hevc", type: 'video/mp4; codecs="hvc1"', src: pack.hevc }));
    return h("video", { className: "agent-packed-video", loop: true, playsInline: true, autoPlay: true, preload: "auto", poster: pack.url,
      "aria-label": cover ? undefined : pack.label, style: fit,
      ref: (video) => { if (video) { video.muted = true; video.play?.()?.catch?.(() => {}); } } }, ...sources);
  };
  /** ProfileBackdrop: the picture, blurred, behind a card or the profile. */
  const Backdrop = ({ name, picture }) => {
    if (!picture) return null;
    const pack = packOf(picture);
    return h("div", { className: copied("hero", "avatarBackdrop"), "aria-hidden": true },
      pack && pack.webm && !stillMotion()
        ? h("div", { className: copied("hero", "avatarBackdropImage") }, h(AgentPortrait, { name, picture, cover: true }))
        : h("div", { className: copied("hero", "avatarBackdropImage"), style: { backgroundImage: `url("${pack ? pack.url : picture}")` } }));
  };

  /** A navigation tab in a panel header (Tabs variant "navigation"): the
   * page's own title (`main`), or a closable tab for what is open beside it. */
  const HeaderTab = ({ label, art, main = false, onClose }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-tabs", "data-variant": "navigation", "data-size": "md", "data-orientation": "horizontal" },
      h("div", { role: "tablist", "aria-label": main ? `${label} header` : "Panel tabs", className: "buzz-tabs-list", "data-orientation": "horizontal" },
        h("span", { className: "buzz-tabs-item", "data-closable": onClose ? "" : undefined },
          h("button", { type: "button", role: "tab", "aria-selected": true, "data-selected": main ? undefined : "", title: label,
              "data-buzz-ui": "", className: "navigation-item", "data-variant": "row" },
            art ? h("span", { className: "buzz-tabs-icon", "aria-hidden": true }, art) : null,
            h("span", { className: "navigation-item-label" }, label)),
          onClose ? h("button", { type: "button", "aria-label": `Close ${label} tab`, title: `Close ${label} tab`, onClick: onClose,
              "data-buzz-ui": "", className: "buzz-button", "data-variant": "ghost", "data-size": "sm", "data-button-shape": "capsule",
              "data-icon-variant": "ghost", "data-icon-size": "xs", "data-icon-shape": "control" },
            h("span", { className: "buzz-button-label" }, icon(ICON.x, 16))) : null)));

  /** The Agents page (AgentsPage.tsx): the page's header tab, a centred
   * column with `tabs` (and `action` beside them) over the content, and
   * `side` (an AgentPanel) beside it when something is open. */
  const AgentBrowse = ({ label, art, tabs, action, side, children }) =>
    h("div", { className: "h-full min-h-0" },
      h(CopiedStyles),
      h("div", { className: copied("page", "browse"), "data-side": side ? "" : undefined },
        h("div", { className: copied("page", "main") },
          h("section", { className: "panel", "data-buzz-surface": "", "data-shape": "panel", "aria-label": label },
            h("div", { className: "flex h-full min-h-0 flex-col" },
              h("header", { "data-buzz-ui": "", className: "panel-header", "data-variant": "default" },
                h("div", { className: "panel-header-title" }, h(HeaderTab, { label, art, main: true }))),
              h("div", { className: "min-h-0 flex-1" },
                h("div", { className: copied("page", "inventory") },
                  h("div", { className: copied("page", "content") },
                    tabs || action ? h("div", { className: "flex flex-wrap items-center justify-between gap-3" }, tabs ?? null, action ?? null) : null,
                    ...each(children))))))),
        side ?? null));

  /** Agents grid gap and the design system's auto-fit component tracks. */
  const Columns = ({ label, min = "14rem", children }) =>
    h("div", { className: copied("card", "grid"), role: "region", "aria-label": label,
      style: { gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}), 1fr))` } },
      h(CopiedStyles), ...each(children));

  /** Board workspace: airy Kanban board or list table on the left with an optional
   * right-hand Buzz card inspector (collapsing cleanly on narrow windows). */
  const BoardWorkspace = ({ label, board, detail, showing = false }) => {
    const box = React.useRef(null);
    const [narrow, setNarrow] = React.useState(false);
    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node || typeof ResizeObserver !== "function") return undefined;
      const watch = new ResizeObserver(() => setNarrow(node.clientWidth < 840));
      watch.observe(node);
      return () => watch.disconnect();
    }, []);
    const pane = { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 };
    const renderedDetail = typeof detail === "function" ? detail(narrow) : detail;
    return h("div", { ref: box, "data-buzz-ui": "", style: { display: "flex", flex: 1, minWidth: 0, minHeight: 0 } },
      narrow && showing ? null : h("div", { role: "region", "aria-label": label,
          style: { ...pane, flex: 1, overflow: "auto", padding: "var(--space-5) var(--space-6)" } }, board),
      renderedDetail ? h("div", { style: { ...pane, flex: narrow ? 1 : "0 0 min(25rem, 38%)",
          borderLeft: narrow ? undefined : "1px solid var(--border-standard)", background: "var(--surface-panel)" } }, renderedDetail) : null);
  };

  /** Multi-column Kanban track: 4 columns by default (or 3 for customer active stages),
   * keeping readable card width without crowding beside the card inspector. */
  const BoardColumns = ({ label, columns = 4, children }) =>
    h("div", { "data-buzz-ui": "", role: "region", "aria-label": label,
        style: { display: "grid", gridTemplateColumns: columns === 3 ? "repeat(3, minmax(15rem, 1fr))" : "repeat(4, minmax(14.25rem, 1fr))", gap: "var(--space-4)",
          alignItems: "start", minHeight: "100%", width: "100%" } },
      ...each(children));

  /** One open-ground Kanban column: color-coded stage dot, title, quiet tabular count,
   * optional quick-add button, and clean drop highlight when dragging. */
  const BoardColumn = ({ label, tone, glyph, count = 0, action, empty = "No cards", dropActive = false, onDragOver, onDragLeave, onDrop, children }) => {
    const items = each(children).filter(Boolean);
    return h("section", { "data-buzz-ui": "", "aria-label": `${label} (${count})`,
        onDragOver, onDragLeave, onDrop,
        style: { display: "flex", flexDirection: "column", gap: "0.625rem", minWidth: 0,
          padding: dropActive ? "var(--space-2)" : 0,
          margin: dropActive ? "calc(-1 * var(--space-2))" : 0,
          borderRadius: "var(--radius-container)",
          border: dropActive ? "1px dashed var(--border-prominent)" : "1px solid transparent",
          background: dropActive ? "color-mix(in srgb, var(--border-prominent) 6%, var(--surface-panel))" : "transparent" } },
      h("header", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)",
          padding: "2px var(--space-1) var(--space-1)" } },
        h("div", { className: "flex items-center gap-2", style: { minWidth: 0 } },
          tone
            ? h("span", { "aria-hidden": true, style: { width: "8px", height: "8px", borderRadius: "var(--radius-pill)", flex: "none", ...tintDot(tone) } })
            : glyph && ICON[glyph] ? h("span", { className: "text-subtle", style: { display: "flex", flex: "none" }, "aria-hidden": true }, icon(ICON[glyph], 14)) : null,
          h("h3", { className: "m-0 text-label-sm text-standard", style: { fontWeight: 600 } }, label),
          h("span", { className: "text-caption text-subtle tabular-nums", "aria-label": `${count} cards` }, String(count))),
        action ?? null),
      items.length
        ? h("ul", { role: "list", style: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "0.625rem" } }, ...items)
        : h("p", { className: "m-0 text-caption text-subtle", style: { padding: "var(--space-5) var(--space-3)", textAlign: "center",
            border: "1px dashed var(--border-standard)", borderRadius: "var(--radius-container)" } }, empty));
  };

  /** One Buzz-native Kanban or triage card: crisp hairline border, bold ink border when
   * selected, dashed violet treatment for `variant="private"`, optional `eyebrow`,
   * 3-line summary, pill `meta`, and non-nested `trailing` action. */
  const BoardCard = ({ title, eyebrow, summary, meta, trailing, selected = false, variant = "default", onOpen, draggable = false, dropBefore = false, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop }) => {
    const isPrivate = variant === "private";
    const cardBorder = selected
      ? "1.5px solid var(--text-standard)"
      : isPrivate
        ? `1px dashed color-mix(in srgb, ${TINT.violet} 48%, var(--border-standard))`
        : "1px solid var(--border-standard)";
    const cardBg = isPrivate
      ? `color-mix(in srgb, ${TINT.violet} 4%, var(--surface-panel))`
      : "var(--surface-panel)";
    const titleColor = isPrivate ? `color-mix(in srgb, ${TINT.violet} 74%, var(--text-standard))` : undefined;
    return h("li", { style: { minWidth: 0, listStyle: "none", borderTop: dropBefore ? "2px solid var(--border-prominent)" : undefined, paddingTop: dropBefore ? "var(--space-1)" : undefined },
        draggable: draggable || undefined, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop },
      h("div", { "data-buzz-ui": "", "data-navigation-card": "", "data-tone": "default", className: "navigation-card",
          style: { background: cardBg, borderRadius: "var(--radius-container)", border: cardBorder,
            boxShadow: selected ? "var(--shadow-sm)" : undefined, overflow: "hidden" } },
        h("div", { className: "navigation-card-row" },
          h("button", { type: "button", "data-variant": "row", "data-multiline": "", "data-buzz-ui": "", className: "navigation-item",
              "data-selected": selected ? "" : undefined, "aria-current": selected ? "true" : undefined, onClick: onOpen,
              style: { padding: "0.875rem 0.9375rem" } },
            h("span", { className: "navigation-item-label" },
              h("span", { style: { display: "flex", flexDirection: "column", gap: "0.4375rem", minWidth: 0, whiteSpace: "normal" } },
                eyebrow ? h("span", { className: "flex items-center justify-between gap-2", style: { minWidth: 0 } }, ...each(eyebrow)) : null,
                h("strong", { className: "text-label-sm text-standard", style: { minWidth: 0, overflowWrap: "anywhere", fontWeight: 500, lineHeight: 1.38, color: titleColor, display: isPrivate ? "inline-flex" : undefined, alignItems: isPrivate ? "center" : undefined, gap: isPrivate ? "0.375rem" : undefined } },
                  isPrivate ? icon(ICON.alert, 13, { style: { flex: "none" } }) : null,
                  title),
                summary ? h("span", { className: "text-body-sm text-subtle",
                  style: { overflow: "hidden", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", lineHeight: 1.42 } }, summary) : null,
                meta ? h("span", { className: "flex flex-wrap items-center gap-1", style: { marginBlockStart: "0.1875rem", gap: "0.375rem" } }, ...each(meta)) : null))),
          trailing ? h("span", { style: { flex: "none", display: "flex", alignItems: "flex-start", gap: "var(--space-1)", paddingBlockStart: "0.625rem", paddingInlineEnd: "0.625rem" } }, ...each(trailing)) : null)));
  };

  /** The card grid (role grid). */
  const AgentGrid = ({ label, busy = false, rows = false, children }) =>
    h("div", { className: copied("card", "grid"), style: rows ? { gridTemplateColumns: "minmax(0, 1fr)" } : undefined },
      h("div", { role: "grid", "aria-label": label, "aria-busy": busy || undefined, className: "contents" }, ...each(children)));

  /** AgentCard.tsx: the portrait large, the name, one line about it
   * (`detail`, after `art`); `badge` top left (where Buzz marks a Bestie),
   * `menu` top right. */
  const AgentCard = ({ name, picture, detail, summary, action, art, badge, menu, compact = false, selected = false, unavailable = false, onSelect, onOpen }) =>
    h("div", { role: "row", className: copied("card", "slot") },
      h("div", { role: "gridcell", "aria-label": name, "aria-selected": selected, "data-selected": String(selected), tabIndex: 0,
          "data-unavailable": unavailable ? "" : undefined, className: copied("card", "card", "agentCard"),
          style: compact ? { minHeight: 0, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-start",
            gap: "var(--space-3)", padding: "var(--space-3) var(--space-4)", textAlign: "start" } : undefined,
          onClick: (event) => { if (!event.target.closest?.("[data-card-control], button, input")) onSelect?.(); },
          onDoubleClick: (event) => { if (!event.target.closest?.("[data-card-control], button, input")) onOpen?.(); },
          onKeyDown: (event) => { if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); (onOpen ?? onSelect)?.(); } } },
        compact ? [
          h(Avatar, { key: "avatar", name, picture, size: "small", shape: "squircle" }),
          h("div", { key: "identity", className: "flex min-w-0 flex-col gap-1", style: { flex: "1 1 12rem", overflowWrap: "anywhere" } },
            h("div", { className: "flex flex-wrap items-center gap-2" }, h("strong", { className: "text-label" }, name), badge),
            summary ? h("span", { className: "text-body-sm text-standard" }, summary) : null,
            detail ? h("span", { className: "text-caption text-secondary" }, detail) : null),
          h("div", { key: "actions", className: "flex items-center gap-1", style: { marginInlineStart: "auto" } }, action, menu),
        ] : [
          h(Backdrop, { key: "backdrop", name, picture }),
          badge ? h("span", { key: "badge", className: copied("card", "bestie") }, badge) : null,
          menu ? h("div", { key: "menu", className: copied("card", "menu") }, menu) : null,
          h("span", { key: "portrait", className: copied("card", "portrait"), "aria-hidden": true }, h(AgentPortrait, { name, picture })),
          h("span", { key: "identity", className: copied("card", "identity") },
            h("span", { className: `${copied("card", "name")} text-label` }, name),
            detail ? h("span", { className: copied("card", "detail") }, art ?? null, h("span", { className: copied("card", "detailText") }, detail)) : null),
        ]));

  /** A picture (a logo) at a glyph's size, for a tab icon or a card's mark. */
  const Picture = ({ src, size = 16 }) => h("img", { src, alt: "", width: size, height: size, style: { display: "block" } });
  /** One of the kit's ICONs at Buzz's glyph size. */
  const Glyph = ({ name, size = 16 }) => icon(ICON[name] ?? ICON.check, size);
  /** The same glyph as a data URL for Buzz's dock and page search. */
  const glyphImage = (name) => {
    const paths = [].concat(ICON[name] ?? ICON.check).map((d) => `<path d="${d}"/>`).join("");
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`)}`;
  };

  /** A mark on a card, drawn as Buzz draws its Bestie mark (a glass-clear
   * button shape): `art` (16px) and a word, in `color`. */
  const CardMark = ({ art, label, color }) =>
    h("span", { "data-buzz-ui": "", className: "buzz-button", "data-variant": "glass-clear", "data-size": "sm", "data-button-shape": "capsule", "aria-hidden": true },
      h("span", { className: "buzz-button-label", style: color ? { color } : undefined }, art ?? null, label));

  /** The open agent beside the grid: a Panel whose header is one closable
   * tab with the agent's portrait (PanelWorkspace). */
  const AgentPanel = ({ name, picture, onClose, children }) =>
    h("aside", { className: copied("page", "side"), onKeyDown: (event) => { if (event.key === "Escape" && !event.defaultPrevented) onClose?.(); } },
      h("section", { className: "panel", "data-buzz-surface": "", "data-shape": "panel", "aria-label": "Agent profile" },
        h("div", { className: copied("panels", "workspace") },
          h("header", { "data-buzz-ui": "", className: "panel-header", "data-variant": "default" },
            h("div", { className: "panel-header-title" },
              h(HeaderTab, { label: name, onClose, art: h("span", { className: "block h-full w-full" }, h(AgentPortrait, { name, picture })) }))),
          h("div", { className: copied("panels", "workspaceBody") },
            h("div", { role: "tabpanel", className: copied("panels", "workspacePane") }, ...each(children))))));

  /** AgentDetails.tsx: the hero (backdrop, portrait, name, `under` it,
   * `actions`), then the agent's sections. `editing` replaces the name with
   * its editor. */
  const AgentProfile = ({ name, picture, under, actions, editing, children }) =>
    h("div", { className: copied("page", "build") },
      h("div", { className: copied("page", "detailsScroll") },
        h("aside", { "aria-label": `${name} identity`, className: `${copied("hero", "hero", "panelHero")} ${copied("page", "identityCard")}` },
          h(Backdrop, { name, picture }),
          h("div", { className: copied("page", "identityPortrait") }, h(AgentPortrait, { name, picture })),
          h("div", { className: copied("page", "identityName") },
            h("h2", { className: "m-0 text-body-lg text-center break-words", style: editing ? { visibility: "hidden" } : undefined }, name),
            editing ? h("div", { className: copied("page", "nameEditor") }, editing) : null),
          under ?? null,
          actions ? h("div", { className: copied("hero", "actions") }, ...each(actions)) : null),
        h("section", { "aria-label": `${name} settings`, className: copied("page", "work") }, ...each(children))));
  /** The name's editor in the hero (Input appearance "heading"). */
  const NameInput = ({ value, onChange, onSubmit, onCancel, label = "Agent name", placeholder = "Name your agent", invalid }) =>
    h("input", { "data-buzz-ui": "", className: "buzz-input", "data-appearance": "heading", "aria-label": label, placeholder, value, autoFocus: true,
      "aria-invalid": invalid || undefined, onChange: (event) => onChange(event.target.value),
      onKeyDown: (event) => { if (event.key === "Enter") { event.preventDefault(); onSubmit?.(); } else if (event.key === "Escape") { event.preventDefault(); onCancel?.(); } } });
  /** Cancel and Save under the name while it is edited. */
  const NameActions = ({ children }) => h("div", { className: copied("page", "nameActions") }, ...each(children));

  /** Menu.tsx: a "…" button (IconButton, `variant` glass-ghost on a card,
   * glass or subtle in a hero) that opens Buzz's menu of `items`
   * ({ label, onSelect, tone: "danger" }). */
  const Menu = ({ label, items, variant = "glass-ghost" }) => {
    const [open, setOpen] = React.useState(false);
    const trigger = React.useRef(null);
    const popup = React.useRef(null);
    const kind = one(["glass-ghost", "glass", "subtle", "ghost"], variant);
    React.useLayoutEffect(() => {
      const list = popup.current, at = trigger.current;
      if (!list || !at || typeof document === "undefined") return undefined;
      if (!open) { try { list.hidePopover?.(); } catch {} return undefined; }
      Object.assign(list.style, { position: "fixed", margin: "0", inset: "auto", top: "0px", left: "0px" });
      try { list.showPopover?.(); } catch {}
      const box = at.getBoundingClientRect();
      list.style.setProperty("--available-width", `${window.innerWidth - 16}px`);
      list.style.setProperty("--available-height", `${Math.max(120, window.innerHeight - box.bottom - 12)}px`);
      Object.assign(list.style, { top: `${box.bottom + 4}px`, left: `${Math.max(8, box.right - list.offsetWidth)}px` });
      list.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
      const away = (event) => { if (!list.contains(event.target) && !at.contains(event.target)) setOpen(false); };
      const keys = (event) => { if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); setOpen(false); at.focus(); } };
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", keys, true);
      return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", keys, true); };
    }, [open]);
    return h(Fragment, null,
      h("button", { ref: trigger, type: "button", "aria-label": label, title: label, "aria-haspopup": "menu", "aria-expanded": open,
          "data-buzz-ui": "", className: "buzz-button", "data-variant": kind, "data-size": "sm", "data-button-shape": "capsule",
          "data-icon-variant": kind, "data-icon-size": "sm", "data-icon-shape": "control", "data-popup-open": open ? "" : undefined,
          onClick: () => setOpen((value) => !value) },
        h("span", { className: "buzz-button-label" }, icon(ICON.dots, 16))),
      h("div", { ref: popup, popover: "manual", role: "menu", "aria-label": label, "data-buzz-ui": "", className: "buzz-menu-popup text-body-sm",
          onKeyDown: (event) => {
            const rows = [...event.currentTarget.querySelectorAll('[role="menuitem"]')];
            const at = rows.indexOf(document.activeElement);
            if (event.key === "ArrowDown") { event.preventDefault(); rows[Math.min(at + 1, rows.length - 1)]?.focus(); }
            else if (event.key === "ArrowUp") { event.preventDefault(); rows[Math.max(at - 1, 0)]?.focus(); }
            else if (event.key === "Tab") setOpen(false);
          } },
        ...items.map((item) => h("div", { key: item.label, role: "menuitem", tabIndex: -1, className: "buzz-menu-item", "data-tone": item.tone === "danger" ? "danger" : "default",
          onPointerMove: (event) => { if (document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true }); },
          onFocus: (event) => event.currentTarget.setAttribute("data-highlighted", ""),
          onBlur: (event) => event.currentTarget.removeAttribute("data-highlighted"),
          onClick: () => { setOpen(false); trigger.current?.focus?.(); item.onSelect?.(); },
          onKeyDown: (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setOpen(false); trigger.current?.focus?.(); item.onSelect?.(); } } },
          item.label))));
  };

  /** Buzz's avatar packs to pick from (the Change avatar dock's posters): `value` is the picture. */
  const AvatarChoices = ({ value, onChange, disabled }) =>
    h("fieldset", { "aria-label": "Agent avatars", disabled, className: "flex flex-wrap gap-2 p-0 m-0", style: { border: 0 } },
      ...AVATARS.map((avatar) => h("button", { key: avatar.id, type: "button", "aria-label": avatar.label, "aria-pressed": avatar.url === value,
          "data-buzz-ui": "", className: "buzz-surface-button", onClick: () => onChange(avatar.url),
          style: { width: "var(--size-control)", height: "var(--size-control)", padding: 0, border: 0, background: "transparent", cursor: "pointer",
            borderRadius: "var(--radius-control)", boxShadow: avatar.url === value ? "inset 0 0 0 2px var(--border-prominent)" : undefined } },
        h("img", { src: avatar.url, alt: "", loading: "lazy", draggable: false, style: { width: "100%", height: "100%", objectFit: "contain" } }))));

  // Lines Buzz writes around its cards.
  const Note = (text) => h("p", { className: "m-0 text-body-sm text-secondary" }, text);
  const ErrorLine = (text) => h("p", { role: "alert", className: "buzz-field-error" }, text);
  const Spinner = () => icon(ICON.loader, 16, { className: "motion-safe:animate-spin" });
  /** A line of progress: Buzz's spinner beside a few words. */
  const Status = (text) => h("span", { role: "status", className: "flex items-center gap-2 text-body-sm text-secondary" }, h(Spinner), text);
  /** A value a row shows but does not change. */
  const Value = (text) => h("span", { className: "text-body-sm" }, text);
  /** A line a row shows as broken (red only for broken). */
  const Alert = (text) => h("span", { role: "alert", className: "text-danger" }, text);
  const Code = (text) => h("code", { className: "text-body tabular-nums", style: { letterSpacing: "0.08em" } }, text);

  // ---- Fleet / Command Center primitives (status matrix, activity strip, data table, command palette, 3-pane workspace) ----
  const TONE_DOT = {
    ok: { background: "color-mix(in srgb, var(--affordance-success) 82%, var(--text-standard) 18%)" },
    working: { background: "var(--text-navigation-unread)" },
    // Dots and rings use the strong danger text colour: the danger affordance is a soft fill that vanishes on dark surfaces.
    warning: { background: "color-mix(in srgb, var(--text-danger) 55%, var(--affordance-success) 45%)" },
    down: { background: "var(--text-danger)" },
    stopped: { background: "var(--text-secondary)", opacity: 0.45 },
    unknown: { background: "transparent", border: "1.5px solid var(--text-secondary)", boxSizing: "border-box" },
  };
  const TONE_BADGE = {
    ok: { background: "var(--affordance-success)", color: "var(--text-standard)", border: "1px solid transparent" },
    working: { background: "color-mix(in srgb, var(--text-navigation-unread) 16%, transparent)", color: "var(--text-standard)", border: "1px solid color-mix(in srgb, var(--text-navigation-unread) 32%, transparent)" },
    warning: { background: "color-mix(in srgb, var(--affordance-danger) 14%, var(--affordance-success) 10%)", color: "var(--text-standard)", border: "1px solid color-mix(in srgb, var(--affordance-danger) 30%, var(--border-standard))" },
    down: { background: "var(--affordance-danger)", color: "var(--text-standard)", border: "1px solid transparent" },
    stopped: { background: "var(--surface-inset)", color: "var(--text-secondary)", border: "1px solid var(--border-standard)" },
    // Drawn as the strip's "Unknown" pill is: the inset surface and a solid border; the hollow dot says "no reading", not a dashed edge.
    unknown: { background: "var(--surface-inset)", color: "var(--text-standard)", border: "1px solid var(--border-standard)" },
  };

  /** Compact semantic status indicator. `unknown` renders as a hollow ring so it is never confused with ok. */
  const StatusDot = ({ tone = "unknown", label, size = 8 }) => {
    const style = TONE_DOT[tone] ?? TONE_DOT.unknown;
    return h("span", {
      role: label ? "img" : undefined, "aria-label": label, "aria-hidden": label ? undefined : true, title: label,
      style: { display: "inline-block", flex: "none", width: `${size}px`, height: `${size}px`, borderRadius: "var(--radius-pill)", ...style },
    });
  };

  /** Semantic status pill (`ok | working | warning | down | stopped | unknown`). */
  const StatusBadge = ({ tone = "unknown", children, title }) => {
    const style = TONE_BADGE[tone] ?? TONE_BADGE.unknown;
    return h("span", {
      title, className: "text-caption whitespace-nowrap",
      style: { display: "inline-flex", alignItems: "center", justifySelf: "start", width: "fit-content", gap: "var(--space-1)", padding: "1px var(--space-2)",
        borderRadius: "var(--radius-pill)", fontWeight: 500, lineHeight: 1.5, ...style },
    }, h(StatusDot, { tone, size: 7 }), children);
  };

  /** A meter of what is left (`label · N% left`), or of a share when `text` names it (`muted` draws it neutral). */
  const QuotaMeter = ({ label, percent, detail, muted = false, text = null }) => h("div", {
    style: { display: "flex", flexDirection: "column", gap: "var(--space-1)", minWidth: 0 },
  }, Strong(text ?? `${label} · ${Number(percent.toFixed(1))}% left`),
  h("div", {
    role: "meter", "aria-label": label, "aria-valuenow": percent, "aria-valuemin": 0, "aria-valuemax": 100,
    style: { height: 4, overflow: "hidden", borderRadius: "var(--radius-pill)", background: "var(--border-standard)" },
  }, h("div", { style: { width: `${percent}%`, height: "100%", background: muted ? "var(--text-secondary)"
    : percent <= 15 ? "var(--text-danger)" : "var(--text-navigation-unread)" } })),
  Caption(detail));

  const QuotaMeters = ({ children }) => h("div", {
    style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 9rem), 1fr))", gap: "var(--space-3)" },
  }, children);

  /** Keycap hint (⌘K, /, ↵). */
  const Kbd = ({ children }) =>
    h("kbd", {
      className: "font-mono text-caption text-subtle whitespace-nowrap",
      style: { display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 var(--space-1)",
        minWidth: "1.25rem", height: "1.25rem", borderRadius: "var(--radius-control)",
        background: "var(--surface-inset)", border: "1px solid var(--border-standard)" },
    }, children);

  /** Fleet top strip: clickable KPI status matrix + proportional distribution bar + optional sparkline. */
  const ActivityStrip = ({ label = "Fleet summary", lead = null, segments = [], activeId = null, onSelect, sparkline = null, trailing = null }) => {
    const total = segments.reduce((sum, seg) => sum + (Number(seg.count) || 0), 0);
    const maxSpark = sparkline?.length ? Math.max(1, ...sparkline.map((b) => Number(b.value) || 0)) : 1;
    return h("div", {
      role: "region", "aria-label": label,
      style: { display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)",
        borderBottom: "1px solid var(--border-standard)", background: "var(--surface-panel)" },
    },
      h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
        h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } },
          lead ? h("span", { className: "text-label-sm text-standard whitespace-nowrap", style: { marginRight: "var(--space-1)" } }, lead) : null,
          ...segments.map((seg) => {
            const active = activeId === seg.id;
            return h("button", {
              key: seg.id, type: "button", title: seg.hint, "aria-pressed": active,
              onClick: () => onSelect?.(active ? null : seg.id),
              className: "text-caption whitespace-nowrap tabular-nums",
              style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", padding: "var(--space-1) var(--space-2)",
                borderRadius: "var(--radius-pill)", cursor: onSelect ? "pointer" : "default",
                background: active ? "var(--interaction-selected)" : "var(--surface-inset)",
                color: "var(--text-standard)",
                border: active ? "1px solid var(--border-prominent)" : "1px solid var(--border-standard)" },
            },
              h(StatusDot, { tone: seg.tone, size: 7 }),
              h("strong", { className: "tabular-nums", style: { fontWeight: 600 } }, String(seg.count ?? 0)),
              h("span", { className: "text-subtle" }, seg.label));
          })),
        h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } },
          sparkline?.length ? h("div", {
            "aria-label": "Activity distribution", title: "Active agents across top communities",
            style: { display: "inline-flex", alignItems: "flex-end", gap: "2px", height: "1.25rem", padding: "0 var(--space-1)" },
          }, ...sparkline.map((bucket, idx) => {
            const pct = Math.max(14, Math.round(((Number(bucket.value) || 0) / maxSpark) * 100));
            const barStyle = TONE_DOT[bucket.tone ?? "working"] ?? TONE_DOT.working;
            return h("span", {
              key: bucket.id ?? idx, title: `${bucket.label}: ${bucket.value}`,
              style: { width: "4px", height: `${pct}%`, borderRadius: "2px", ...barStyle },
            });
          })) : null,
          trailing ?? null)),
      total > 0 ? h("div", {
        "aria-hidden": true,
        style: { display: "flex", height: "4px", width: "100%", borderRadius: "var(--radius-pill)", overflow: "hidden",
          background: "var(--surface-inset)", gap: "1px" },
      }, ...segments.filter((s) => (Number(s.count) || 0) > 0).map((seg) => {
        const fill = seg.tone === "unknown"
          ? { background: "var(--border-prominent)" }
          : (TONE_DOT[seg.tone] ?? TONE_DOT.stopped);
        return h("span", {
          key: seg.id, title: `${seg.label}: ${seg.count}`,
          style: { flex: `${seg.count} 0 0`, minWidth: "3px", ...fill },
        });
      })) : null);
  };

  /** Compact "Needs you" attention lane above the fleet table. */
  const AttentionLane = ({ title = "Needs you", countLabel = null, items = [], onSelect, onAction, onJump, collapsed = false, onToggle, limit = 6 }) => {
    const [all, setAll] = React.useState(false);
    if (!items.length) return null;
    const shown = collapsed ? [] : all ? items : items.slice(0, limit);
    const overflow = items.length - shown.length;
    return h("section", {
      "aria-label": title,
      style: { display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)",
        borderBottom: "1px solid var(--border-standard)",
        background: "color-mix(in srgb, var(--affordance-danger) 6%, var(--surface-panel))" },
    },
      h("div", { className: "flex items-center justify-between gap-2" },
        h("div", { className: "flex items-center gap-2" },
          h(StatusDot, { tone: items.some((i) => i.severity === "down") ? "down" : "warning", size: 8 }),
          h("span", { className: "text-label-sm text-standard" }, title),
          h("span", { className: "text-caption text-subtle tabular-nums" }, countLabel ? countLabel(items.length) : String(items.length))),
        onToggle ? h(Button, { variant: "ghost", size: "sm", onClick: onToggle }, collapsed ? `Show (${items.length})` : "Hide") : null),
      !collapsed ? h("div", {
        style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(18rem, 1fr))", gap: "var(--space-2)" },
      }, ...shown.map((item, idx) => h("div", {
        key: item.id ?? `${item.title}-${idx}`,
        // What happened, what to do (it may wrap), then the action on its own line: the button never squeezes the words.
        style: { display: "flex", flexDirection: "column", alignItems: "stretch", gap: "var(--space-2)",
          padding: "var(--space-2) var(--space-3)", borderRadius: "var(--radius-control)",
          background: "var(--surface-panel)", border: "1px solid var(--border-standard)", minWidth: 0 },
      },
        h("button", {
          type: "button", onClick: () => onSelect?.(item),
          style: { display: "flex", flexDirection: "column", gap: "2px", minWidth: 0, flex: 1, textAlign: "left",
            background: "transparent", border: 0, padding: 0, cursor: "pointer", color: "inherit" },
        },
          h("span", { className: "flex items-center gap-1 text-label-sm text-standard", style: { minWidth: 0 } },
            h(StatusDot, { tone: item.severity === "down" ? "down" : "warning", size: 7 }),
            h("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.title)),
          item.detail ? h("span", { className: "text-caption text-subtle",
            style: { overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" } }, item.detail) : null),
        (item.action && onAction) || (item.jump && onJump) ? h("span", { style: { display: "flex", alignItems: "center", gap: "var(--space-1)" } },
          item.action && onAction ? h(Button, { size: "sm", variant: "outline", onClick: () => onAction(item) }, item.action) : null,
          item.jump && onJump ? h(IconButton, { label: `Open ${item.title}`, glyph: "external", onClick: () => onJump(item) }) : null) : null))) : null,
      !collapsed && (overflow > 0 || all) && items.length > limit
        ? h("span", null, h(Button, { variant: "ghost", size: "sm", onClick: () => setAll((v) => !v) }, all ? "Show fewer" : `Show ${overflow} more`))
        : null);
  };

  /** Dense sticky-header sortable & groupable DataTable for 100-500+ rows. */
  const DataTable = ({ label = "Data table", columns = [], rows = [], groups = null, sort = null, onSort, selectedId = null, onSelect, onActivate, empty = null }) => {
    const flatRows = groups ? groups.flatMap((g) => g.rows) : rows;
    const onKeyDown = (event) => {
      if (!flatRows.length) return;
      const idx = flatRows.findIndex((r) => r.id === selectedId);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const next = flatRows[Math.min(idx + 1, flatRows.length - 1)] ?? flatRows[0];
        if (next) onSelect?.(next);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prev = flatRows[Math.max(idx - 1, 0)] ?? flatRows[0];
        if (prev) onSelect?.(prev);
      } else if (event.key === "Enter" && idx >= 0) {
        event.preventDefault();
        onActivate?.(flatRows[idx]);
      }
    };
    if (!flatRows.length) return empty ?? h(EmptyState, { glyph: "inbox", title: "Nothing matches", frame: "none" });
    const renderRow = (row) => {
      const selected = row.id === selectedId;
      return h("tr", {
        key: row.key ?? row.id, "aria-selected": selected, tabIndex: selected ? 0 : -1,
        onClick: () => onSelect?.(row), onDoubleClick: () => onActivate?.(row),
        style: { height: "2.75rem", cursor: "pointer",
          background: selected ? "var(--interaction-selected)" : "transparent",
          borderBottom: "1px solid var(--border-standard)" },
      }, ...columns.map((col) => h("td", {
        key: col.key,
        className: col.numeric ? "tabular-nums" : undefined,
        style: { padding: "var(--space-1) var(--space-2)", verticalAlign: "middle",
          textAlign: col.align ?? "left", width: col.width, maxWidth: col.maxWidth, minWidth: col.minWidth,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: col.wrap ? "normal" : "nowrap" },
      }, col.render ? col.render(row) : (row[col.key] ?? ""))));
    };
    return h("div", {
      role: "region", "aria-label": label, tabIndex: 0, onKeyDown,
      style: { flex: 1, minHeight: 0, overflow: "auto", outline: "none" },
    },
      h("table", { style: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed" } },
        h("thead", null,
          h("tr", { style: { borderBottom: "1px solid var(--border-standard)" } },
            ...columns.map((col) => {
              const sorted = sort?.key === col.key;
              return h("th", {
                key: col.key, scope: "col",
                "aria-sort": sorted ? (sort.dir === "asc" ? "ascending" : "descending") : "none",
                style: { position: "sticky", top: 0, zIndex: 1, background: "var(--surface-panel)",
                  padding: "var(--space-2)", textAlign: col.align ?? "left", width: col.width,
                  borderBottom: "1px solid var(--border-standard)", fontWeight: 500 },
              }, col.sortable && onSort
                ? h("button", {
                  type: "button", onClick: () => onSort(col.key),
                  className: "text-caption text-subtle whitespace-nowrap",
                  style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", background: "transparent",
                    border: 0, padding: 0, cursor: "pointer", color: sorted ? "var(--text-standard)" : undefined, fontWeight: sorted ? 600 : 500 },
                }, col.label, sorted ? icon(sort.dir === "asc" ? ICON.up : ICON.down, 12) : null)
                : h("span", { className: "text-caption text-subtle whitespace-nowrap" }, col.label));
            }))),
        h("tbody", null,
          ...(groups
            ? groups.flatMap((group) => [
              h("tr", { key: `group-${group.id}`, style: { background: "var(--surface-inset)", borderBottom: "1px solid var(--border-standard)" } },
                h("td", { colSpan: columns.length, style: { padding: "var(--space-1) var(--space-2)" } },
                  h("div", { className: "flex items-center justify-between gap-2" },
                    h("span", { className: "flex items-center gap-2 text-label-sm text-standard" },
                      group.tone ? h(StatusDot, { tone: group.tone, size: 7 }) : null,
                      group.label,
                      h("span", { className: "text-caption text-subtle tabular-nums" }, String(group.count ?? group.rows.length))),
                    group.meta ? h("span", { className: "text-caption text-subtle" }, group.meta) : null))),
              ...group.rows.map(renderRow),
            ])
            : rows.map(renderRow)))));
  };

  /** ⌘K Quick Jump Command Palette using native popover="manual". */
  const CommandPalette = ({ open = false, onClose, query = "", onQueryChange, placeholder = "Jump to agent, community, or host…", groups = [], empty = "No matches", onSelect, onJump }) => {
    const popup = React.useRef(null);
    const input = React.useRef(null);
    const flat = groups.flatMap((g) => g.items.map((item) => ({ ...item, _group: g.label })));
    const [activeIdx, setActiveIdx] = React.useState(0);
    React.useEffect(() => { setActiveIdx(0); }, [query, open]);
    React.useLayoutEffect(() => {
      const node = popup.current;
      if (!node || typeof document === "undefined") return undefined;
      if (!open) { try { node.hidePopover?.(); } catch {} return undefined; }
      Object.assign(node.style, {
        position: "fixed", margin: "0", inset: "auto",
        top: "min(14vh, 6.5rem)", left: "50%", transform: "translateX(-50%)",
        width: "min(36rem, calc(100vw - 2rem))", maxHeight: "min(70vh, 32rem)",
      });
      try { node.showPopover?.(); } catch {}
      input.current?.focus?.({ preventScroll: true });
      const away = (event) => { if (!node.contains(event.target)) onClose?.(); };
      const keys = (event) => { if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); onClose?.(); } };
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", keys, true);
      return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", keys, true); };
    }, [open]);
    const handleKeyDown = (event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); setActiveIdx((i) => Math.min(i + 1, Math.max(0, flat.length - 1))); }
      else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
      else if (event.key === "Enter" && flat[activeIdx]) {
        event.preventDefault();
        if (event.metaKey || event.ctrlKey) onJump?.(flat[activeIdx]);
        else onSelect?.(flat[activeIdx]);
        onClose?.();
      }
    };
    let cursor = -1;
    return h("div", {
      ref: popup, popover: "manual", role: "dialog", "aria-label": "Command palette",
      "data-buzz-ui": "",
      style: { display: open ? "flex" : "none", flexDirection: "column", overflow: "hidden",
        background: "var(--surface-panel)", color: "var(--text-standard)",
        border: "1px solid var(--border-prominent)", borderRadius: "var(--radius-container)",
        boxShadow: "var(--shadow-sm)" },
      onKeyDown: handleKeyDown,
    },
      h("div", { style: { display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)",
        borderBottom: "1px solid var(--border-standard)" } },
        icon(ICON.search, 16, { className: "text-subtle shrink-0" }),
        h("input", {
          ref: input, type: "search", value: query, placeholder, "aria-label": placeholder,
          onChange: (event) => onQueryChange?.(event.target.value),
          className: "text-body-sm text-standard",
          style: { flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "var(--text-standard)" },
        }),
        h(Kbd, null, "Esc")),
      h("div", { role: "listbox", style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-2)" } },
        !flat.length
          ? h("div", { className: "text-body-sm text-subtle text-center", style: { padding: "var(--space-6)" } }, empty)
          : groups.filter((g) => g.items.length).map((group) => h("div", { key: group.label, style: { marginBlockEnd: "var(--space-2)" } },
            h("div", { className: "text-caption text-subtle", style: { padding: "var(--space-1) var(--space-2)", fontWeight: 600 } }, group.label),
            ...group.items.map((item) => {
              cursor += 1;
              const myIdx = cursor;
              const active = myIdx === activeIdx;
              return h("button", {
                key: item.id, type: "button", role: "option", "aria-selected": active,
                onMouseEnter: () => setActiveIdx(myIdx),
                onClick: (event) => { if (event.metaKey || event.ctrlKey) onJump?.(item); else onSelect?.(item); onClose?.(); },
                style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)",
                  width: "100%", textAlign: "left", padding: "var(--space-2)", border: 0,
                  borderRadius: "var(--radius-control)", cursor: "pointer",
                  background: active ? "var(--interaction-selected)" : "transparent", color: "var(--text-standard)" },
              },
                h("span", { className: "flex items-center gap-2", style: { minWidth: 0, flex: 1 } },
                  item.tone ? h(StatusDot, { tone: item.tone, size: 7 }) : null,
                  h("span", { style: { display: "flex", flexDirection: "column", minWidth: 0 } },
                    h("span", { className: "text-label-sm text-standard", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.title),
                    item.subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.subtitle) : null)),
                item.meta ? h("span", { className: "text-caption text-subtle whitespace-nowrap" }, item.meta) : null);
            })))),
      h("div", { className: "flex flex-wrap items-center justify-between gap-2 text-caption text-subtle",
        style: { padding: "var(--space-2) var(--space-3)", borderTop: "1px solid var(--border-standard)", background: "var(--surface-inset)" } },
        h("span", { className: "flex items-center gap-2" }, h(Kbd, null, "↑↓"), "Navigate", h(Kbd, null, "↵"), "Focus", h(Kbd, null, "⌘↵"), "Open in Buzz"),
        h("span", { className: "tabular-nums" }, `${flat.length} results`)));
  };

  /** Responsive 3-pane Command Center workspace (top strip, attention lane, left community rail, center main, right agent drawer). */
  const CommandWorkspace = ({ label = "Command Center", strip = null, lane = null, rail = null, railHeader = null, railLabel = "Communities", main = null, mainHeader = null, drawer = null, drawerLabel = "Agent details" }) => {
    const box = React.useRef(null);
    const [width, setWidth] = React.useState(1280);
    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node || typeof ResizeObserver !== "function") return undefined;
      const update = () => setWidth(node.clientWidth || 1280);
      update();
      const watch = new ResizeObserver(update);
      watch.observe(node);
      return () => watch.disconnect();
    }, []);
    const narrow = width < 760;
    const compactRail = width < 1040;
    const pane = { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 };
    return h("div", { ref: box, "data-buzz-ui": "", role: "region", "aria-label": label, style: { display: "flex", flexDirection: "column", flex: 1, minWidth: 0, minHeight: 0 } },
      strip,
      lane,
      h("div", { style: { display: "flex", flex: 1, minWidth: 0, minHeight: 0 } },
        rail && !compactRail && !(narrow && drawer) ? h("aside", {
          "aria-label": railLabel,
          style: { ...pane, flex: "0 0 17.5rem", borderRight: "1px solid var(--border-standard)", background: "var(--surface-panel)" },
        },
          railHeader ? h("div", { style: { flex: "0 0 auto", padding: "var(--space-2)", borderBottom: "1px solid var(--border-standard)" } }, railHeader) : null,
          h("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-2)" } }, rail)) : null,
        !(narrow && drawer) ? h("div", { style: { ...pane, flex: 1 } },
          mainHeader ? h("div", { style: { flex: "0 0 auto" } }, mainHeader) : null,
          h("div", { style: { ...pane, flex: 1 } }, main)) : null,
        drawer ? h("aside", {
          "aria-label": drawerLabel,
          style: { ...pane, flex: narrow ? 1 : "0 0 min(25rem, 38%)", borderLeft: narrow ? undefined : "1px solid var(--border-standard)", background: "var(--surface-panel)" },
        }, drawer) : null));
  };

  /** A compact rail row with a clickable main button and sibling trailing actions (never nests buttons). */
  const RailRow = ({ label, subtitle, leading, meta, trailing, selected = false, onClick }) =>
    h("div", {
      "data-buzz-ui": "", "data-navigation-card": "", "data-tone": "default", className: "navigation-card",
      style: { display: "flex", alignItems: "center", gap: "var(--space-1)", paddingInlineEnd: "var(--space-1)",
        borderRadius: "var(--radius-control)", background: selected ? "var(--interaction-selected)" : "transparent" },
    },
      h("button", {
        type: "button", "data-variant": "row", "data-multiline": subtitle ? "" : undefined, "data-buzz-ui": "",
        className: "navigation-item", "data-selected": selected ? "" : undefined, "aria-current": selected ? "true" : undefined,
        onClick,
        style: { flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)",
          padding: "var(--space-1) var(--space-2)", background: "transparent", border: 0, textAlign: "left", cursor: "pointer" },
      },
        h("span", { className: "flex items-center gap-2", style: { minWidth: 0, flex: 1 } },
          leading ?? null,
          h("span", { style: { display: "flex", flexDirection: "column", minWidth: 0 } },
            h("span", { className: "text-label-sm text-standard", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, label),
            subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, subtitle) : null)),
        meta ? h("span", { className: "text-caption text-subtle tabular-nums whitespace-nowrap shrink-0" }, meta) : null),
      trailing ? h("span", { className: "flex items-center gap-1 shrink-0" }, ...each(trailing)) : null);

  /** A tone's ring color around an avatar: who is working, stuck or down, read at a glance. */
  const TONE_RING = {
    ok: "color-mix(in srgb, var(--affordance-success) 70%, var(--text-standard) 30%)",
    working: "var(--text-navigation-unread)",
    warning: "color-mix(in srgb, var(--text-danger) 60%, var(--text-standard) 25%)",
    down: "var(--text-danger)",
    stopped: "var(--border-prominent)",
    unknown: "var(--border-standard)",
  };
  /** Agent avatars in a row, each ringed in its status tone (Buzz's squircle agent avatars), then "+N". They sit
   * apart rather than overlapping so every ring and initial stays readable. */
  const AvatarStack = ({ items = [], max = 10, label }) => {
    const shown = items.slice(0, max);
    const more = items.length - shown.length;
    return h("span", { "data-buzz-ui": "", role: "img", "aria-label": label ?? items.map((i) => i.label ?? i.name).join(", "),
      style: { display: "inline-flex", alignItems: "center", paddingInlineStart: "4px", minHeight: "28px" } },
      ...shown.map((item, i) => h("span", {
        key: item.key ?? `${item.name}-${i}`, title: item.label ?? item.name,
        style: { display: "inline-flex", marginInlineStart: i ? "8px" : 0, borderRadius: "30%",
          boxShadow: `0 0 0 2px var(--surface-panel), 0 0 0 4px ${TONE_RING[item.tone] ?? TONE_RING.unknown}`,
          opacity: item.tone === "stopped" || item.tone === "unknown" ? 0.6 : 1 },
      }, h(Avatar, { name: item.name, picture: item.picture, size: "tiny", shape: "squircle" }))),
      more > 0 ? h("span", { className: "text-caption text-subtle tabular-nums", style: { marginInlineStart: "var(--space-2)" } }, `+${more}`) : null);
  };
  /** A community at a glance: its name, one status line, its agents as rings, a stats line, and a way in. Every tile has the
   * same four rows, so a grid of them lines up: the name's row holds nothing else (a status chip beside it would eat its width),
   * and the status line carries the chip and, on the same line, who needs a look or who is working. The whole card selects;
   * `actions` sit beside it, never inside the button. */
  const CommunityTile = ({ title, subtitle, status = null, headline = null, avatars = null, stats = null, actions = null, selected = false, onSelect, tone = "unknown" }) =>
    h("div", {
      "data-buzz-ui": "",
      style: { display: "flex", alignItems: "stretch", minWidth: 0, borderRadius: "var(--radius-panel, 12px)",
        border: `1px solid ${tone === "down" ? "color-mix(in srgb, var(--affordance-danger) 55%, var(--border-standard))" : "var(--border-standard)"}`,
        background: selected ? "var(--interaction-selected)" : "var(--surface-panel)" },
    },
      h("button", {
        type: "button", onClick: onSelect, "aria-pressed": selected ? "true" : undefined,
        style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-3)",
          background: "transparent", border: 0, textAlign: "left", cursor: "pointer", color: "inherit" },
      },
        h("span", { style: { display: "flex", flexDirection: "column", minWidth: 0 } },
          h("span", { className: "text-body-lg text-standard", style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, title),
          subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, subtitle) : null),
        h("span", { className: "flex items-center gap-2", style: { minWidth: 0, minHeight: "1.5rem" } },
          status,
          headline ? h("span", { className: "text-body-sm text-standard", style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: headline }, headline) : null),
        avatars ?? h("span", { className: "text-caption text-subtle", style: { minHeight: "28px", display: "flex", alignItems: "center" } }, "No agents seen"),
        h("span", { className: "text-caption text-secondary", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, stats ?? " ")),
      actions ? h("span", { className: "flex flex-col items-center gap-1", style: { padding: "var(--space-2) var(--space-1)" } }, ...each(actions)) : null);
  /** Tiles that fill the width and scale to dozens of communities. */
  const TileGrid = ({ label, children }) =>
    h("div", { role: "list", "aria-label": label, "data-buzz-ui": "",
      style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(17.5rem, 1fr))", gap: "var(--space-3)", padding: "var(--space-3)", alignContent: "start" } },
      ...each(children).map((child, i) => h("div", { role: "listitem", key: child?.key ?? i, style: { minWidth: 0 } }, child)));

  return { VARIANTS, SectionTitle, Group, Row, Button, Input, Switch, SwitchRow, Pill, Popup, Native, TextField, Stack, Column, Actions, Note, ErrorLine, Spinner, Status, Value, Alert, Code,
    Header, IconButton, PanelHeader, Page, Subview, Surface, PanelBody, Fill, Toolbar, Badge, SearchField, EmptyState, NavItem, Tabs, Disclosure, CountBadge, Dot, LinkChip, OneTimeCode, CodeColumn, Failure, Notice,
    Frame, Avatar, Byline, Canvas, Layers, CanvasImage, QuietLine, Question, Permits, Article, InfoCard, Chip, ChipRow, AvatarCell, Hero, FlowStrip, Accordion, RosterTable, DiffText, ChangeTable, MediaPair, DecisionBar, DecisionCard, Skeleton, Checkbox, SelectRow, ListGroup, Split, MessageCard, MessageRow,
    BoardWorkspace, BoardColumns, BoardColumn, BoardCard, TonePill, FilterPills, ContextBox,
    StatusDot, StatusBadge, QuotaMeter, QuotaMeters, Kbd, ActivityStrip, AttentionLane, DataTable, CommandPalette, CommandWorkspace, RailRow, AvatarStack, CommunityTile, TileGrid,
    Title, Heading, Paragraph, Caption, Strong, Lines, Line, Pre, ICON,
    AgentBrowse, AgentGrid, AgentCard, Columns, CardMark, AgentPortrait, AgentPanel, AgentProfile, NameInput, NameActions, Menu, AvatarChoices, HeaderTab, Picture, Glyph, glyphImage, COPIED, COPIED_FROM, AVATARS };
}
// ---- end buzz-ui kit ----

export const inject = ["react", "relay", "pages", "panels", "conversation", "navigation", "agents"];

const PLUGIN = "black4.roadmap";
const PANEL = "black4-roadmap";
const BLACK4_ORIGIN = "https://black4.communities.buzz.xyz";
const BLACK4_ROADMAP = "3fb2f992-82af-471b-9326-8c3500648b3e";
const COLUMNS = [
  { id: "now", label: "Now", glyph: "circleDot", tone: "cyan" },
  { id: "next", label: "Next", glyph: "arrowRight", tone: "amber" },
  { id: "later", label: "Later", glyph: "clock", tone: "violet" },
  { id: "done", label: "Done", glyph: "circleCheck", tone: "teal" },
];
const FEEDBACK_KINDS = [
  { id: "bug", label: "Bug" },
  { id: "feature", label: "Feature" },
  { id: "connector", label: "Connector" },
];
const FEEDBACK_IMPACTS = [
  { id: "blocking", label: "Blocking" },
  { id: "annoying", label: "Annoying" },
  { id: "idea", label: "Idea" },
];
const STAFF_FILTERS = [
  { value: "all", label: "All" },
  { value: "work", label: "With chat" },
  { value: "requested", label: "Requested" },
  { value: "needs_title", label: "Needs title" },
];
const ITEM_KINDS = [
  { id: "task", label: "Task", tone: "neutral" },
  { id: "decision", label: "Decision", tone: "violet" },
  { id: "blocker", label: "Blocker", tone: "magenta" },
  { id: "onboarding", label: "Onboarding", tone: "teal" },
  { id: "request", label: "Request", tone: "cyan" },
];
const WAITING_OPTIONS = [
  { id: "black4", label: "Black 4", tone: "amber" },
  { id: "customer", label: "Customer", tone: "cyan" },
  { id: "none", label: "None", tone: "neutral" },
];
const VISIBILITY_OPTIONS = [
  { id: "shared", label: "Shared" },
  { id: "internal", label: "Black 4 internal" },
];
const itemKindLabel = (id) => ITEM_KINDS.find((item) => item.id === id)?.label ?? "Task";
const itemKindTone = (id) => ITEM_KINDS.find((item) => item.id === id)?.tone ?? "neutral";
const waitingTone = (id) => (id === "black4" ? "amber" : id === "customer" ? "cyan" : "neutral");
const waitingLabel = (id, businessName) => {
  if (id === "black4") return "Waiting on Black 4";
  if (id === "customer") return businessName ? `Waiting on ${businessName}` : "Waiting on customer";
  return "";
};
const hostOf = (value) => {
  try { return new URL(String(value ?? "").replace(/^relay:/, "")).host.toLowerCase(); }
  catch { return ""; }
};
const parseBuzzMessageUrl = (url) => {
  if (typeof url !== "string" || !url.startsWith("buzz://message?")) return null;
  try {
    const parsed = new URL(url);
    const channel = parsed.searchParams.get("channel") ?? "";
    const id = parsed.searchParams.get("id") ?? "";
    const root = parsed.searchParams.get("thread") ?? undefined;
    if (!CHANNEL.test(channel) || !HEX.test(id) || (root && !HEX.test(root))) return null;
    return { channel, id, root };
  } catch { return null; }
};
const cleanItemDetails = (value) => String(value ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 4000).trimEnd().toWellFormed();
const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "when", "into", "have", "has", "was", "are",
  "not", "but", "you", "your", "our", "can", "cant", "could", "should", "would", "will", "just",
  "more", "some", "also", "then", "than", "them", "they", "their", "what", "which", "about", "after",
  "before", "still", "only", "been", "does", "dont", "cant", "black", "roadmap", "feedback",
]);
const BEGIN = "<!-- black4.roadmap v1 -->";
const END = "<!-- /black4.roadmap -->";
const ENTRY = "<!-- roadmap-card ";
const HEX = /^[0-9a-f]{64}$/;
const CARD_ID = /^(?:[0-9a-f]{64}|[0-9a-f-]{36})$/;
const CHANNEL = /^[a-zA-Z0-9_-]{1,128}$/;
const POST_KINDS = [9, 40002];
const PRIVATE_TITLE = "Idea from a private chat";
const errorText = (error) => error instanceof Error ? error.message : String(error);
const columnName = (id) => COLUMNS.find((column) => column.id === id)?.label;
const columnTone = (id) => COLUMNS.find((column) => column.id === id)?.tone ?? "neutral";
const kindLabel = (id) => FEEDBACK_KINDS.find((item) => item.id === id)?.label ?? "Feature";
const impactLabel = (id) => FEEDBACK_IMPACTS.find((item) => item.id === id)?.label ?? "Annoying";
const impactTone = (id) => (id === "blocking" ? "magenta" : id === "annoying" ? "amber" : "neutral");
const tag = (event, key) => event.tags.find(([name]) => name === key)?.[1];
const messageChannel = (event) => {
  const tags = event.tags.filter(([name]) => name === "h");
  return tags.length === 1 && typeof tags[0][1] === "string" && CHANNEL.test(tags[0][1]) ? tags[0][1] : undefined;
};
const linked = (value) => value && typeof value.channel === "string" && CHANNEL.test(value.channel) && HEX.test(value.id)
  && (!value.root || HEX.test(value.root));
const messageLink = ({ channel, id, root }) => `buzz://message?${new URLSearchParams({
  channel, id, ...(root && { thread: root }),
})}`;
const cleanTitle = (value) => value.trim().replace(/\s+/g, " ").slice(0, 160).trimEnd().toWellFormed();
const lookupText = (value) => value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");

export function parseFeedbackDraft(content) {
  const raw = String(content ?? "").slice(0, 4096).trim();
  const match = raw.match(/^Black 4 feedback draft\r?\n([^\r\n]+)\r?\n([\s\S]+)$/);
  if (!match) return null;
  const title = cleanTitle(match[1]);
  let rest = match[2].replace(/^\r?\n/, "");
  let kind = "feature";
  let impact = "annoying";
  for (let i = 0; i < 2; i++) {
    const kindMatch = rest.match(/^(?:Category|Kind|Type)\s*:\s*(bug|feature|connector)\r?\n+/i);
    if (kindMatch) { kind = kindMatch[1].toLowerCase(); rest = rest.slice(kindMatch[0].length); continue; }
    const impactMatch = rest.match(/^(?:Impact|Severity|Priority)\s*:\s*(blocking|annoying|idea)\r?\n+/i);
    if (impactMatch) { impact = impactMatch[1].toLowerCase(); rest = rest.slice(impactMatch[0].length); continue; }
    break;
  }
  const details = cleanDetails(rest);
  if (!title || !details) return null;
  return { title, details, kind, impact };
}

function similarityTerms(value) {
  return [...new Set(
    lookupText(value).replace(/[^a-z0-9\s]+/g, " ").split(" ")
      .filter((term) => term.length >= 3 && !STOP_WORDS.has(term)),
  )];
}

export function findSimilarCards(cards, title, details = "", limit = 3) {
  if (!Array.isArray(cards) || !cards.length) return [];
  const normTitle = lookupText(title ?? "");
  const titleTerms = similarityTerms(title ?? "");
  const detailTerms = similarityTerms(details ?? "").slice(0, 16);
  const terms = [...new Set([...titleTerms, ...detailTerms])];
  if (!normTitle && !terms.length) return [];
  return cards.flatMap((card) => {
    const cardTitle = lookupText(card.title);
    const cardText = `${cardTitle} ${lookupText(card.details ?? "")}`;
    let score = 0;
    if (normTitle.length >= 4 && (cardTitle === normTitle || cardTitle.includes(normTitle) || normTitle.includes(cardTitle))) score += 6;
    for (const term of titleTerms) {
      if (cardTitle.includes(term)) score += 2.5;
      else if (cardText.includes(term)) score += 1;
    }
    for (const term of detailTerms) {
      if (titleTerms.includes(term)) continue;
      if (cardTitle.includes(term)) score += 1.5;
      else if (cardText.includes(term)) score += 0.5;
    }
    return score >= 2 ? [{ card, score }] : [];
  }).sort((a, b) => b.score - a.score || (b.card.upvotes ?? 0) - (a.card.upvotes ?? 0)).slice(0, limit).map(({ card }) => card);
}

const LEGACY_OWNER = "__legacy__";

export function readSessionRoster(session, { viewer, label } = {}) {
  const humans = new Map();
  const agents = new Map();
  const archivedKeys = new Set();
  const missing = [];
  if (!session) return { humans, agents, archivedKeys, missing, hydrated: false };
  let profiles;
  try { profiles = session.profiles?.snapshot?.(); } catch { profiles = undefined; }
  const viewerKey = typeof viewer === "string" && HEX.test(viewer.toLowerCase()) ? viewer.toLowerCase() : null;
  const hydrated = !!(profiles && typeof profiles.size === "number" && profiles.size > 0);

  const seenMissing = new Set();
  try {
    const channels = session.channels?.list?.()?.channels ?? [];
    for (const ch of channels) {
      if (!ch || ch.archived || !Array.isArray(ch.members)) continue;
      for (const rawKey of ch.members) {
        if (typeof rawKey !== "string") continue;
        const key = rawKey.toLowerCase();
        if (!HEX.test(key)) continue;
        if (profiles && !profiles.has(rawKey) && !profiles.has(key) && !seenMissing.has(key)) {
          seenMissing.add(key);
          missing.push(key);
        }
      }
    }
  } catch {}

  if (profiles && typeof profiles.forEach === "function") {
    profiles.forEach((profile, rawKey) => {
      if (typeof rawKey !== "string") return;
      const pubkey = rawKey.toLowerCase();
      if (!HEX.test(pubkey)) return;
      if (!profile) return;
      if (profile.archived === true || profile.deleted === true || profile.removed === true) {
        archivedKeys.add(pubkey);
        return;
      }
      const isAgent = profile.isAgent === true;
      const rawName = !profile.nameIsFallback && typeof profile.name === "string" && profile.name.trim()
        ? profile.name.trim()
        : (typeof profile.displayName === "string" && profile.displayName.trim() ? profile.displayName.trim() : "");
      const name = rawName || (!isAgent && pubkey === viewerKey ? "You" : "");
      if (!name) return;
      const picture = typeof profile.picture === "string" && profile.picture.trim() ? profile.picture.trim() : undefined;
      const entry = {
        pubkey,
        name,
        picture,
        isAgent,
        isViewer: !isAgent && pubkey === viewerKey,
        ...(label ? { communityLabel: label } : {}),
      };
      if (isAgent) agents.set(pubkey, entry);
      else humans.set(pubkey, entry);
    });
  }
  return { humans, agents, archivedKeys, missing, hydrated };
}

export function collectCommunityRoster({ target, communityReader, targetBusiness = null, businesses = [] } = {}) {
  const viewer = typeof target?.viewer === "string" && HEX.test(target.viewer.toLowerCase())
    ? target.viewer.toLowerCase()
    : null;
  const activeSession = target?.session ?? null;
  const activeHost = hostOf(target?.origin);
  const humanMap = new Map();
  const agentMap = new Map();
  const byPubkey = new Map();
  const archivedKeys = new Set();
  const missingKeys = new Set();
  const hydratedHosts = new Set();
  const sessions = [];
  const missingBySession = new Map();
  const seenSessions = new Set();

  const mergeEntry = (bucket, pubkey, entry, staffOnly) => {
    const existing = bucket.get(pubkey);
    if (!existing) {
      const next = staffOnly ? { ...entry, staffOnly: true } : entry;
      bucket.set(pubkey, next);
      byPubkey.set(pubkey, next);
    } else if (!existing.picture && entry.picture) {
      const upgraded = { ...existing, picture: entry.picture };
      bucket.set(pubkey, upgraded);
      byPubkey.set(pubkey, upgraded);
    }
  };

  const ingest = (session, opts = {}) => {
    if (!session || seenSessions.has(session)) return;
    seenSessions.add(session);
    sessions.push(session);
    const { humans, agents, archivedKeys: sessionArchived, missing, hydrated } = readSessionRoster(session, { viewer, label: opts.label });
    if (hydrated && opts.host) hydratedHosts.add(opts.host);
    if (missing.length) {
      missingBySession.set(session, missing);
      for (const key of missing) missingKeys.add(key);
    }
    for (const key of sessionArchived) archivedKeys.add(key);
    for (const [pubkey, person] of humans) mergeEntry(humanMap, pubkey, person, opts.staffOnly);
    for (const [pubkey, bot] of agents) mergeEntry(agentMap, pubkey, bot, opts.staffOnly);
  };

  let inventory = null;
  try { inventory = communityReader?.snapshot?.() ?? null; } catch { inventory = null; }
  const readerViewer = inventory?.viewer ?? viewer;
  const retainedForHost = (host) => {
    if (!host || !communityReader || !readerViewer) return null;
    const membership = (inventory?.memberships ?? []).find((m) => m?.id && hostOf(m.id) === host);
    if (!membership) return null;
    try { return communityReader.retained?.({ viewer: readerViewer, communityOrigin: membership.id })?.session ?? null; }
    catch { return null; }
  };

  if (targetBusiness) {
    if (targetBusiness.host && targetBusiness.host === activeHost) {
      ingest(activeSession, { label: targetBusiness.name, host: activeHost });
    } else {
      const bizSession = retainedForHost(targetBusiness.host);
      if (bizSession) ingest(bizSession, { label: targetBusiness.name, host: targetBusiness.host });
      // Also allow assigning Black 4 staff humans or staff agents from the active Black 4 community.
      ingest(activeSession, { label: "Black 4", host: activeHost, staffOnly: !!bizSession });
    }
  } else {
    ingest(activeSession, { host: activeHost });
    for (const biz of businesses ?? []) {
      if (!biz?.host || biz.host === activeHost) continue;
      const bizSession = retainedForHost(biz.host);
      if (bizSession) ingest(bizSession, { label: biz.name, host: biz.host });
    }
  }

  const sortRoster = (entries) => [...entries].sort((a, b) => {
    if (a.isViewer !== b.isViewer) return a.isViewer ? -1 : 1;
    if (!!a.staffOnly !== !!b.staffOnly) return a.staffOnly ? 1 : -1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
  const hasBusinessSession = targetBusiness?.host ? hydratedHosts.has(targetBusiness.host) : hydratedHosts.has(activeHost);
  return {
    humans: sortRoster(humanMap.values()),
    agents: sortRoster(agentMap.values()),
    byPubkey,
    activeAgentKeys: new Set(agentMap.keys()),
    archivedKeys,
    missingKeys,
    hydratedHosts,
    hasBusinessSession,
    sessions,
    missingBySession,
  };
}

export function resolveAssignee(item, rosterOrByPubkey, viewer) {
  if (!item) return null;
  const byPubkey = rosterOrByPubkey instanceof Map ? rosterOrByPubkey : rosterOrByPubkey?.byPubkey;
  const rawKey = typeof item.ownerPubkey === "string" && HEX.test(item.ownerPubkey.toLowerCase())
    ? item.ownerPubkey.toLowerCase()
    : null;
  const viewerKey = typeof viewer === "string" && HEX.test(viewer.toLowerCase()) ? viewer.toLowerCase() : null;
  if (rawKey) {
    const live = byPubkey?.get?.(rawKey);
    const name = live?.name || (typeof item.ownerName === "string" && item.ownerName.trim()) || `Buzz user (${rawKey.slice(0, 8)}…)`;
    return {
      pubkey: rawKey,
      name,
      picture: live?.picture,
      isViewer: !!viewerKey && rawKey === viewerKey,
    };
  }
  const fallback = typeof item.ownerName === "string" ? item.ownerName.trim() : "";
  if (fallback) return { pubkey: null, name: fallback, picture: undefined, isViewer: false };
  return null;
}

export function resolveAgentAssignee(item, rosterOrByPubkey, itemBusinessHost = "") {
  if (!item) return null;
  const isMap = rosterOrByPubkey instanceof Map;
  const byPubkey = isMap ? rosterOrByPubkey : rosterOrByPubkey?.byPubkey;
  const archivedKeys = isMap ? null : rosterOrByPubkey?.archivedKeys;
  const activeAgentKeys = isMap ? null : rosterOrByPubkey?.activeAgentKeys;
  const missingKeys = isMap ? null : rosterOrByPubkey?.missingKeys;
  const hydratedHosts = isMap ? null : rosterOrByPubkey?.hydratedHosts;
  const hasHostSession = itemBusinessHost
    ? !!hydratedHosts?.has?.(itemBusinessHost)
    : (!isMap && !!rosterOrByPubkey?.hasBusinessSession);

  const rawKey = typeof item.agentPubkey === "string" && HEX.test(item.agentPubkey.toLowerCase())
    ? item.agentPubkey.toLowerCase()
    : null;
  if (rawKey) {
    // Killed/archived agents gracefully fall off and appear unassigned.
    if (archivedKeys?.has?.(rawKey)) return null;
    const live = byPubkey?.get?.(rawKey);
    if (live && live.isAgent !== false) {
      return { pubkey: rawKey, name: live.name, picture: live.picture };
    }
    // When this business's community session is loaded and the agent is gone (killed or removed),
    // gracefully fall off as unassigned instead of rendering a dead ghost agent.
    if (hasHostSession && !missingKeys?.has?.(rawKey) && (!activeAgentKeys || !activeAgentKeys.has(rawKey))) {
      return null;
    }
    const name = (typeof item.agentName === "string" && item.agentName.trim()) || `Agent (${rawKey.slice(0, 8)}…)`;
    return { pubkey: rawKey, name, picture: undefined };
  }
  const fallback = typeof item.agentName === "string" ? item.agentName.trim() : "";
  if (fallback) return { pubkey: null, name: fallback, picture: undefined };
  return null;
}

export function buildAssigneeOptions(roster, currentPubkey, currentName, { emptyLabel = "No owner", fallbackPrefix = "Buzz user", dropMissing = false } = {}) {
  const normKey = typeof currentPubkey === "string" && HEX.test(currentPubkey.toLowerCase())
    ? currentPubkey.toLowerCase()
    : "";
  const trimmedName = typeof currentName === "string" ? currentName.trim() : "";
  const options = [{ id: "", label: emptyLabel }];
  const byId = new Map();
  for (const person of roster ?? []) {
    const label = person.isViewer
      ? `${person.name} (You)`
      : person.staffOnly
        ? `${person.name} (Black 4)`
        : person.name;
    options.push({ id: person.pubkey, label });
    byId.set(person.pubkey, person);
  }
  const keepMissingKey = normKey && !byId.has(normKey) && !dropMissing;
  const keepLegacy = !normKey && trimmedName && !dropMissing;
  if (keepMissingKey) {
    options.push({ id: normKey, label: trimmedName || `${fallbackPrefix} (${normKey.slice(0, 8)}…)` });
  } else if (keepLegacy) {
    options.push({ id: LEGACY_OWNER, label: trimmedName });
  }
  const value = normKey
    ? (byId.has(normKey) || keepMissingKey ? normKey : "")
    : (keepLegacy ? LEGACY_OWNER : "");
  const resolve = (nextId) => {
    if (!nextId) return { pubkey: "", name: "" };
    if (nextId === LEGACY_OWNER) return { pubkey: "", name: trimmedName };
    const found = byId.get(nextId);
    return {
      pubkey: nextId,
      name: (found?.name || (nextId === normKey ? trimmedName : "")).slice(0, 120),
    };
  };
  return { value, options, resolve };
}

async function hashPublicCardId(rawId) {
  if (!globalThis.crypto?.subtle) return null;
  const bytes = new TextEncoder().encode(`black4-product-roadmap-card:v1\0${rawId}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function formatShortDate(iso) {
  if (!iso) return "";
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return "";
  }
}

function hasNamedTitle(card) {
  return !card.privateSource || card.title !== PRIVATE_TITLE;
}

function sameTitle(first, second) {
  return hasNamedTitle(first) && hasNamedTitle(second) && lookupText(first.title) === lookupText(second.title);
}

function searchCards(cards, query, column) {
  const normalized = lookupText(query);
  if (CARD_ID.test(normalized)) {
    const exact = cards.find((card) => card.id === normalized && (!column || card.column === column));
    return exact ? [exact] : [];
  }
  const terms = normalized.split(" ").filter(Boolean);
  return cards.flatMap((card) => {
    if (column && card.column !== column) return [];
    if (!normalized) return [{ card, rank: 0 }];
    const title = lookupText(card.title);
    if (title === normalized) return [{ card, rank: 0 }];
    if (terms.every((term) => title.includes(term))) return [{ card, rank: 1 }];
    const text = `${title} ${lookupText(card.details)}`;
    return terms.every((term) => text.includes(term)) ? [{ card, rank: 2 }] : [];
  }).sort((a, b) => a.rank - b.rank).map(({ card }) => card);
}

const cleanDetails = (value) => value.replace(/\r\n?/g, "\n").trim().slice(0, 1600).trimEnd().toWellFormed();
const escape = (value) => value.replace(/[\\`*_{}[\]<>#!|~]/g, "\\$&");
const formatDetails = (details) => details.split(/\r?\n/).map((line) => `> ${escape(line)}`).join("\n");

function renderBoard(cards) {
  const groups = COLUMNS.map(({ id, label }) => [
    `### ${label}`,
    ...cards.filter((card) => card.column === id).map((card) => {
      const links = [
        card.source && `[Source](${messageLink(card.source)})`,
        card.work && `[Work chat](${messageLink(card.work)})`,
      ].filter(Boolean);
      // '-' is legal unescaped in URLs but not inside an HTML comment pair.
      const record = encodeURIComponent(JSON.stringify(card)).replaceAll("-", "%2D");
      return [
        `- ${escape(card.title)}${links.length ? ` · ${links.join(" · ")}` : ""}`,
        card.details && `\n${formatDetails(card.details)}`,
        `\n${ENTRY}${record} -->`,
      ].filter(Boolean).join("\n");
    }),
  ].join("\n\n"));
  return [BEGIN, "## Roadmap", ...groups, END].join("\n\n");
}

function parseBoard(content) {
  const first = content.indexOf(BEGIN);
  const last = content.indexOf(END);
  if (first === -1 && last === -1) return {
    cards: [],
    write: (cards) => `${content}${content ? "\n\n" : ""}${renderBoard(cards)}\n`,
  };
  const invalid = () => new Error("The Roadmap section in Canvas was changed manually. Restore its last valid version in Canvas History.");
  if (first === -1 || last < first || content.indexOf(BEGIN, first + 1) !== -1
    || content.indexOf(END, last + 1) !== -1) throw invalid();
  const section = content.slice(first, last + END.length);
  const cards = [];
  const seen = new Set();
  for (const line of section.split("\n").filter((line) => line.startsWith(ENTRY))) {
    let card;
    try {
      if (!line.endsWith(" -->")) throw invalid();
      card = JSON.parse(decodeURIComponent(line.slice(ENTRY.length, -4)));
    } catch {
      throw invalid();
    }
    if (!card || !CARD_ID.test(card.id) || seen.has(card.id) || !columnName(card.column)
      || typeof card.title !== "string" || !card.title || cleanTitle(card.title) !== card.title
      || typeof card.details !== "string" || cleanDetails(card.details) !== card.details
      || (card.source && !linked(card.source)) || (card.work && !linked(card.work))
      || (card.command && !HEX.test(card.command)) || (card.privateSource && card.privateSource !== true)) throw invalid();
    seen.add(card.id);
    cards.push(card);
  }
  if (renderBoard(cards) !== section) throw invalid();
  return {
    cards,
    write: (items) => content.slice(0, first) + renderBoard(items) + content.slice(last + END.length),
  };
}

function commandOf(event) {
  if (event.kind !== 9 || !HEX.test(event.id) || !messageChannel(event) || event.content.length > 1700) return null;
  const hasMention = event.tags.some(([type, id]) => type === "p" && HEX.test(id));
  const command = event.content.trim().match(
    /^(?:(@[^\r\n]{1,160}?(?:[,:]\s*|\s+)))?(?:please\s+)?(?:add|save|put)\s+(?:that|this|it)\s+to\s+(?:the\s+)?roadmap(?:\s*[:—]\s*([^\r\n]+))?[.!?]?$/i,
  );
  if (!command || (command[1] && !hasMention)) return null;
  return { title: command[2] ? cleanTitle(command[2]) : undefined };
}

function threadRefs(event) {
  const refs = event.tags.filter(([name, id]) => name === "e" && HEX.test(id));
  const markedRoot = refs.find((ref) => ref[3] === "root")?.[1];
  const markedParent = refs.find((ref) => ref[3] === "reply")?.[1];
  if (markedRoot || markedParent) return { root: markedRoot || markedParent, parent: markedParent || markedRoot };
  const unmarked = refs.filter((ref) => !ref[3]);
  return { root: unmarked[0]?.[1], parent: unmarked.at(-1)?.[1] };
}

function eventText(event) {
  if (event.kind === 9) return event.content;
  try {
    const content = JSON.parse(event.content)?.content;
    return typeof content === "string" ? content : "";
  } catch {
    return "";
  }
}

function fromText(content) {
  const details = cleanDetails(content);
  const [first, ...rest] = details.split("\n");
  const firstLine = first.replace(/^\s*[>#*\-]+\s+/, "").trim();
  const title = cleanTitle(firstLine) || "Idea from Buzz";
  return { title, details: firstLine.length <= 160 ? rest.join("\n").trim() : details };
}

function readRoadmap(session) {
  const candidates = session.channels.list().channels.filter((item) =>
    item.name.replace(/^#/, "").toLowerCase() === "roadmap" && !item.archived
    && ["stream", "forum"].includes(item.channelType) && !item.metadataPending && !item.metadataCached);
  if (candidates.length > 1) throw new Error("More than one #roadmap channel is visible. Give the others a distinct name.");
  return candidates[0];
}

const writable = (session, channel) => !!session.canvas.available && !!channel
  && ["owner", "admin", "member"].includes(channel.viewerRole)
  && !channel.readOnly && !channel.cached && !channel.archived;

function sourceCanBeShared(session, channel, roadmap) {
  if (channel === roadmap.id) return true;
  const source = session.channels.get?.(channel);
  return !!source && source.visibility === "public" && !source.private && !source.hidden
    && !source.huddle && !source.metadataPending && !source.metadataCached && !source.cached
    && ["stream", "forum"].includes(source.channelType);
}

const sourceOf = (event) => ({ channel: messageChannel(event), id: event.id, root: threadRefs(event).root });
const eventMs = (event) => {
  const ms = Number(tag(event, "ms"));
  return Number.isSafeInteger(ms) && Math.floor(ms / 1000) === event.created_at ? ms : event.created_at * 1000;
};

async function findSource(session, command, signal) {
  const channel = messageChannel(command);
  const { root, parent } = threadRefs(command);
  const filters = [];
  if (parent) filters.push({ kinds: POST_KINDS, ids: [parent], "#h": [channel], limit: 1 });
  if (!parent || parent === root) filters.push({
    kinds: POST_KINDS, "#h": [channel], ...(root ? { "#e": [root] } : { top_level: true }),
    until: command.created_at, limit: 24,
  });
  const events = (await session.readRemote(filters, { signal })).filter((event) =>
    messageChannel(event) === channel && POST_KINDS.includes(event.kind)
    && !commandOf(event) && tag(event, "audience") !== "agents" && eventText(event).trim());
  const chosen = events.find((event) => event.id === parent && parent !== root);
  if (chosen) return chosen;
  return events.filter((event) => eventMs(event) < eventMs(command)
      && threadRefs(event).root === root && event.id !== command.id)
    .sort((a, b) => eventMs(b) - eventMs(a) || a.id.localeCompare(b.id))[0]
    ?? events.find((event) => event.id === parent);
}

function abortablePause(delay, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delay);
    signal.addEventListener("abort", abort, { once: true });
  });
}

// All callers write objects against the latest Canvas revision. A local queue
// also avoids competing with this device's own unresolved Canvas outbox item.
export function createStore(session, active, lifetime) {
  let queue = Promise.resolve();
  const getChannel = () => {
    lifetime.throwIfAborted();
    if (!active()) throw new Error("The Buzz community changed. Open Roadmap again.");
    const roadmap = readRoadmap(session);
    if (!roadmap) throw new Error("Join a channel named #roadmap in this community.");
    return roadmap;
  };
  const assertWrite = (channel) => {
    if (getChannel().id !== channel || !writable(session, session.channels.get?.(channel)))
      throw new Error("You need write access to #roadmap.");
  };
  const readBoard = async () => {
    const channel = getChannel();
    const head = await session.canvas.read(channel.id);
    if (getChannel().id !== channel.id) throw new Error("The roadmap channel changed.");
    return { head, cards: parseBoard(head?.content ?? "").cards };
  };
  const read = async () => (await readBoard()).cards;
  const change = (update, signal = lifetime, preflight) => {
    const channel = getChannel().id;
    const work = queue.then(async () => {
      const bound = AbortSignal.any([signal, lifetime]);
      for (let turn = 0; turn < 4; turn++) {
        bound.throwIfAborted();
        assertWrite(channel);
        const head = await session.canvas.read(channel);
        const board = parseBoard(head?.content ?? "");
        const result = update(board.cards);
        if (result.cards === board.cards) return result.value;
        const sameSecond = head ? (head.created_at + 1) * 1000 - Date.now() : 0;
        if (sameSecond > 2200) throw new Error("The Canvas clock is ahead. Try again in a moment.");
        if (sameSecond > 0) await abortablePause(sameSecond, bound);
        bound.throwIfAborted();
        assertWrite(channel);
        preflight?.();
        try {
          await session.canvas.save(channel, board.write(result.cards), head?.id, { preserveApproval: true });
          return result.value;
        } catch (error) {
          const reason = errorText(error);
          // Only retry proven rejection. Ambiguous delivery stays with Buzz's Outbox.
          if (turn === 3 || (error?.name !== "CanvasConflictError"
            && !reason.startsWith("conflict:") && !reason.startsWith("Please wait a second"))) throw error;
        }
      }
    });
    queue = work.catch(() => {});
    return work;
  };
  const add = ({ title, details, column = "later", source, command, privateSource, feedbackId }, signal, preflight) => {
    const card = { id: feedbackId ?? command ?? source?.id ?? crypto.randomUUID(), title: cleanTitle(title),
      details: cleanDetails(details), column, ...(source && { source }), ...(command && { command }),
      ...(privateSource && { privateSource: true }) };
    if (!card.title || !columnName(card.column)) throw new Error("Enter a title and choose a column.");
    return change((cards) => {
      const existing = cards.find((item) => item.id === card.id
        || (card.source && item.source?.id === card.source.id && item.source.channel === card.source.channel))
        ?? cards.find((item) => sameTitle(item, card));
      return existing ? { cards, value: existing } : { cards: [...cards, card], value: card };
    }, signal, preflight);
  };
  const update = (id, changeCard, signal) => change((cards) => {
    const current = cards.find((card) => card.id === id);
    if (!current) throw new Error("This card is no longer on the roadmap.");
    const next = changeCard(current);
    if (lookupText(current.title) !== lookupText(next.title)
      && cards.some((card) => card.id !== id && sameTitle(card, next)))
      throw new Error("A roadmap card already has that title.");
    return { cards: next === current ? cards : cards.map((card) => card.id === id ? next : card), value: next };
  }, signal);
  const move = (id, targetColumn, beforeId, signal) => change((cards) => {
    if (!columnName(targetColumn)) throw new Error("Choose a valid column.");
    const current = cards.find((card) => card.id === id);
    if (!current) throw new Error("This card is no longer on the roadmap.");
    if (beforeId === id) return { cards, value: current };
    const updated = current.column === targetColumn ? current : { ...current, column: targetColumn };
    const rest = cards.filter((card) => card.id !== id);
    let insertAt = rest.length;
    if (beforeId) {
      const targetIndex = rest.findIndex((card) => card.id === beforeId && card.column === targetColumn);
      if (targetIndex >= 0) insertAt = targetIndex;
    } else {
      let lastInColumn = -1;
      for (let i = 0; i < rest.length; i++) if (rest[i].column === targetColumn) lastInColumn = i;
      if (lastInColumn >= 0) insertAt = lastInColumn + 1;
    }
    const nextCards = [...rest.slice(0, insertAt), updated, ...rest.slice(insertAt)];
    const unchanged = nextCards.length === cards.length && nextCards.every((card, index) => card === cards[index]);
    return { cards: unchanged ? cards : nextCards, value: updated };
  }, signal);
  const initialize = () => change((cards) => ({ cards: [...cards] }));
  return { getChannel, assertWrite, read, readBoard, initialize, add, update, move };
}

function privateSources(scope) {
  // Only the originating Buzz account on this computer gets the source link.
  // Never put a private channel ID, message ID or body in the shared Canvas.
  const key = (id) => `black4.roadmap.private-source.v1:${scope}:${id}`;
  return {
    save(id, source) {
      try { localStorage.setItem(key(id), JSON.stringify(source)); } catch { /* Shared card can still be saved. */ }
    },
    read(id) {
      try {
        const source = JSON.parse(localStorage.getItem(key(id)));
        return linked(source) ? source : undefined;
      } catch { return undefined; }
    },
  };
}

async function captureCommand(store, session, origins, command, signal) {
  const request = commandOf(command);
  if (!request) throw new Error("Send “Add that to the roadmap” to capture an idea.");
  const roadmap = store.getChannel();
  const sourceChannel = messageChannel(command);
  if (!sourceCanBeShared(session, sourceChannel, roadmap)) {
    const message = await findSource(session, command, signal).catch(() => undefined);
    signal.throwIfAborted();
    origins.save(command.id, sourceOf(message ?? command));
    return store.add({ title: request.title || PRIVATE_TITLE, details: "", privateSource: true, command: command.id }, signal);
  }
  const message = await findSource(session, command, signal).catch((error) => {
    if (!request.title) throw error;
  });
  signal.throwIfAborted();
  if (!message && !request.title) throw new Error("Pick the message to save or enter a title.");
  const draft = message ? fromText(eventText(message)) : { title: request.title, details: "" };
  return store.add({
    ...draft, title: request.title ?? draft.title,
    details: request.title && message ? eventText(message) : draft.details,
    source: sourceOf(message ?? command), command: command.id,
  }, signal, () => {
    if (!sourceCanBeShared(session, sourceChannel, roadmap))
      throw new Error("Access to the source changed. Send the request again.");
  });
}

function workBody(card) {
  return [`Roadmap · ${escape(card.title)}`, card.details && formatDetails(card.details),
    card.source && `[Open the source conversation](${messageLink(card.source)})`].filter(Boolean).join("\n\n");
}

export function createWorkStarter(store, session, lifetime) {
  const starting = new Map();
  return (card) => {
    if (starting.has(card.id)) return starting.get(card.id);
    const run = (async () => {
      const channel = store.getChannel().id;
      const current = (await store.read()).find((item) => item.id === card.id);
      if (!current) throw new Error("This card is no longer on the roadmap.");
      const outbox = session.outbox;
      const recovery = { key: `black4-roadmap:work:${channel}:${card.id.slice(0, 32)}`, value: card.id };
      let winningWork;
      const hold = async (id) => {
        const updated = await store.update(card.id, (item) => item.work ? item : {
          ...item, work: { channel, id, root: id },
        }, lifetime);
        if (updated.work.id !== id) {
          winningWork = updated.work;
          throw new Error("A teammate already started this chat.");
        }
      };
      let id = current.work?.id;
      if (id) {
        const [existing] = await session.readRemote([{
          kinds: [9], ids: [id], "#h": [channel], limit: 1, consistency: "strong",
        }], { signal: lifetime });
        if (existing?.id === id && messageChannel(existing) === channel) return current.work;
      }
      store.assertWrite(channel);
      if (!outbox?.supports(9) || !outbox.sendHeld) throw new Error("This Buzz cannot start a work chat. Update Buzz and retry.");
      const pending = await outbox.recovery(recovery.key);
      if (pending && pending.recovery?.value === recovery.value && (!id || pending.event.id === id)) {
        id = pending.event.id;
        if (["failed", "unknown"].includes(pending.delivery)) {
          if (!outbox.snapshot().some((item) => item.event.id === id))
            throw new Error("Retry this chat on the Buzz window that started it.");
          outbox.retry(id, () => !lifetime.aborted, hold);
        }
      } else if (id) {
        throw new Error("This chat is still being sent. Reopen the card on the device that started it to retry.");
      } else {
        id = outbox.sendHeld({ kind: 9, content: workBody(current), tags: [["h", channel]] },
          hold, recovery, () => !lifetime.aborted);
      }
      try {
        await session.channelWrites.delivered(id, () => !lifetime.aborted, false, false);
      } catch (error) {
        if (!winningWork) throw error;
        await outbox.dismiss(id, recovery);
        return winningWork;
      }
      await outbox.acknowledge(id).catch(() => {});
      return { channel, id, root: id };
    })();
    starting.set(card.id, run);
    run.finally(() => starting.delete(card.id)).catch(() => {});
    return run;
  };
}

function createRuntime(ctx, connected, relayService = ctx.relay) {
  const { session, origin, viewer } = connected;
  const lifetime = new AbortController();
  const active = () => !lifetime.signal.aborted && relayService.snapshot().session === session
    && relayService.snapshot().status === "ready";
  const store = createStore(session, active, lifetime.signal);
  const startWork = createWorkStarter(store, session, lifetime.signal);
  const origins = privateSources(session.scope);
  const notices = new Map();
  const listeners = new Set();
  const captures = new Map();
  const emit = (id, state) => {
    if (!active()) return;
    notices.set(id, state);
    if (notices.size > 100) notices.delete(notices.keys().next().value);
    listeners.forEach((listener) => listener(state));
  };
  const capture = (command) => {
    if (!active() || command.pubkey !== viewer || !commandOf(command)) return;
    if (captures.has(command.id)) return captures.get(command.id);
    emit(command.id, { pending: true });
    const run = captureCommand(store, session, origins, command, lifetime.signal).then((card) => {
      emit(command.id, { card });
      return card;
    }, (error) => {
      emit(command.id, { error: errorText(error) });
      throw error;
    });
    captures.set(command.id, run);
    run.finally(() => captures.delete(command.id)).catch(() => {});
    return run;
  };
  // The native outbox calls us after relay confirmation, including sends in
  // human chats and private Solo chats without an agent in the conversation.
  const stopSend = session.outbox?.observeSend((event) => {
    if (!commandOf(event)) return;
    return () => { capture(event)?.catch(() => {}); };
  });
  const stopLive = session.subscribeLive(({ events }) => {
    for (const event of events) {
      if (event.pubkey !== viewer || notices.has(event.id)) continue;
      if (commandOf(event)) capture(event)?.catch(() => {});
    }
  });
  const open = async (link) => {
    if (!active()) throw new Error("Open Roadmap again in the original community.");
    const nav = ctx.navigation ?? (() => { try { return ctx.reflect?.get?.("navigation"); } catch { return undefined; } })();
    if (!nav?.open) throw new Error("Buzz couldn’t open that conversation.");
    const result = await nav.open({
      version: 1, kind: "conversation", scope: { viewer, communityOrigin: origin },
      channelId: link.channel, messageId: link.id, threadRootId: link.root,
    });
    if (result.status === "failed") throw new Error("Buzz couldn’t open that conversation.");
  };
  return {
    session, origin, viewer, active, store, capture, startWork, open, emit, origins,
    notice: (id) => notices.get(id),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      lifetime.abort();
      stopSend?.();
      stopLive();
      listeners.clear();
    },
  };
}

const originKey = (value) => {
  try {
    const url = new URL(value);
    url.protocol = url.protocol === "wss:" ? "https:" : url.protocol === "ws:" ? "http:" : url.protocol;
    return url.origin;
  } catch {
    return "";
  }
};

export function apply(ctx) {
  const React = ctx.react;
  const h = React.createElement;
  const { useEffect, useState, useSyncExternalStore } = React;
  const ui = buzzUi(React, { nativeSelect: true });
  const relayService = ctx.relay;
  const agentsService = ctx.agents;
  const HostDialog = ctx.reflect.get("ui")?.Dialog;
  const HostMarkdown = ctx.conversation?.ui?.Markdown;
  const HostThread = ctx.conversation?.ui?.Thread;
  const HostDocumentEditor = ctx.conversation?.ui?.DocumentEditor;
  const optional = (name) => { try { return ctx.reflect.get(name); } catch { return undefined; } };
  const navigationService = ctx.navigation ?? optional("navigation");
  const shortcutsService = optional("shortcuts");
  const notificationsService = optional("notifications");
  const getCommunityReader = () => optional("communityReader");
  const ensuredProfileKeys = new WeakMap();
  const idleSubscribe = () => () => {};
  let runtime;

  const previewText = (details) => {
    if (!details) return "";
    return details
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, "")
      .replace(/[`*_~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  const channelLabel = (session, channelId) => {
    const raw = session?.channels?.get?.(channelId)?.name;
    if (!raw) return "";
    return raw.startsWith("#") ? raw : `#${raw}`;
  };

  const typing = () => {
    if (typeof document === "undefined") return false;
    const active = document.activeElement;
    if (!active) return false;
    const tagName = String(active.tagName ?? "").toUpperCase();
    return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT" || !!active.isContentEditable;
  };

  function CardMarkdown({ content, session }) {
    if (!content) return null;
    if (HostMarkdown) return h(HostMarkdown, { content, session, scale: "document" });
    return ui.Paragraph(content);
  }

  ctx.effect(() => {
    const connect = () => {
      const snapshot = relayService.snapshot();
      if (runtime?.active()) return;
      runtime?.stop();
      runtime = snapshot.status === "ready" && snapshot.origin && snapshot.viewer
        ? createRuntime(ctx, snapshot, relayService) : undefined;
    };
    const stop = relayService.subscribe(connect);
    connect();
    return () => {
      stop();
      runtime?.stop();
      runtime = undefined;
    };
  });

  const openBoard = () => navigationService?.open?.({ version: 1, kind: "page", pluginId: PLUGIN, pageId: "board" });

  function Dialog({ title, close, children }) {
    if (HostDialog) return h(HostDialog, {
      open: true, title, onOpenChange: (open) => { if (!open) close(); }, dismissOnOutsideClick: false,
    }, children);
    return h(ui.Notice, { title }, children, h(ui.Button, { onClick: close }, "Close"));
  }

  const connection = () => {
    try { return ctx.reflect.get("black4Roadmap") ?? null; }
    catch { return null; }
  };
  const observeBridge = (listener) => {
    try {
      return ctx.on?.("internal/service", (name) => {
        if (name === "black4Roadmap") listener();
      }) ?? idleSubscribe();
    } catch { return idleSubscribe(); }
  };
  const noIdentity = () => null;
  const staffBoard = (target, identity) => {
    if (!identity?.staff || !target?.active() || originKey(target.origin) !== BLACK4_ORIGIN) return false;
    try {
      return target.store.getChannel().id === BLACK4_ROADMAP
        && writable(target.session, target.session.channels.get?.(BLACK4_ROADMAP));
    } catch { return false; }
  };
  const hasEngagement = (bridge) => !!bridge?.supports?.("vote_product_roadmap_card");
  const hasCustomerRoadmap = (bridge) => !!bridge?.supports?.("list_roadmap_items");
  const canWriteCustomerRoadmap = (bridge) => !!bridge?.supports?.("save_roadmap_item");

  // Business directory cache for resolving the active community -> businessId
  // and powering Staff's cross-customer picker.
  let businessCache = { generation: null, loadedAt: 0, list: [], byHost: new Map(), ready: false };
  const businessListeners = new Set();
  const subscribeBusinesses = (listener) => { businessListeners.add(listener); return () => businessListeners.delete(listener); };
  const readBusinessCache = () => businessCache;
  let businessInFlight = null;
  const loadBusinesses = async (bridge, identity, { force = false } = {}) => {
    if (!bridge || !identity || !bridge.supports?.("list_businesses")) return businessCache;
    if (!force && businessCache.generation === identity.generation && businessCache.ready && Date.now() - businessCache.loadedAt < 60000) {
      return businessCache;
    }
    if (!force && businessInFlight && businessInFlight.generation === identity.generation) return businessInFlight.promise;
    const promise = bridge.call(identity, "list_businesses", {}).then((answer) => {
      const list = [];
      const byHost = new Map();
      for (const row of answer?.businesses ?? []) {
        if (typeof row?.businessId !== "string" || row.status === "retired") continue;
        const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : row.businessId;
        const host = hostOf(row.buzzCommunity?.communityId ?? row.buzzCommunity?.host);
        const entry = { id: row.businessId, name, host };
        list.push(entry);
        if (host) byHost.set(host, byHost.has(host) ? null : entry);
      }
      for (const [host, entry] of byHost) if (!entry) byHost.delete(host);
      list.sort((a, b) => a.name.localeCompare(b.name));
      businessCache = { generation: identity.generation, loadedAt: Date.now(), list, byHost, ready: true };
      for (const listener of [...businessListeners]) listener();
      return businessCache;
    }).catch(() => businessCache).finally(() => {
      if (businessInFlight?.promise === promise) businessInFlight = null;
    });
    businessInFlight = { generation: identity.generation, promise };
    return promise;
  };
  const businessForOrigin = (cache, origin) => {
    const host = hostOf(origin);
    if (host && cache?.byHost?.has(host)) return cache.byHost.get(host);
    if (cache?.list?.length === 1 && originKey(origin) !== BLACK4_ORIGIN) return cache.list[0];
    return null;
  };

  // Shared published-board cache so MessageCard accessories, FeedbackForm duplicate
  // detection, ProductBoard, and Staff demand counts stay synchronized cleanly.
  let productCache = { generation: null, data: null, loadedAt: 0 };
  const productListeners = new Set();
  const subscribeProduct = (listener) => { productListeners.add(listener); return () => productListeners.delete(listener); };
  const readProductCache = () => productCache;
  const setProductCache = (generation, data) => {
    productCache = { generation, data, loadedAt: Date.now() };
    for (const listener of [...productListeners]) listener();
  };
  const patchCachedVote = (generation, cardId, voted, upvotes) => {
    if (productCache.generation !== generation || !productCache.data?.cards) return;
    setProductCache(generation, {
      ...productCache.data,
      cards: productCache.data.cards.map((item) => item.id === cardId ? { ...item, upvoted: voted, upvotes } : item),
    });
  };
  let productInFlight = null;
  const loadProductBoard = async (bridge, identity, { force = false } = {}) => {
    if (!bridge || !identity) return null;
    if (!force && productCache.generation === identity.generation && productCache.data && Date.now() - productCache.loadedAt < 30000) {
      return productCache.data;
    }
    if (!force && productInFlight && productInFlight.generation === identity.generation) return productInFlight.promise;
    const promise = bridge.call(identity, "read_product_roadmap").then((board) => {
      setProductCache(identity.generation, board);
      return board;
    }).finally(() => {
      if (productInFlight?.promise === promise) productInFlight = null;
    });
    productInFlight = { generation: identity.generation, promise };
    return promise;
  };

  // Live untriaged feedback count for staff dock badge & Feedback tab CountBadge.
  let feedbackBadge = { generation: null, count: 0 };
  const feedbackBadgeListeners = new Set();
  const subscribeFeedbackBadge = (listener) => { feedbackBadgeListeners.add(listener); return () => feedbackBadgeListeners.delete(listener); };
  const setFeedbackBadgeCount = (generation, count) => {
    if (feedbackBadge.generation === generation && feedbackBadge.count === count) return;
    feedbackBadge = { generation, count: Math.max(0, Number(count) || 0) };
    for (const listener of [...feedbackBadgeListeners]) listener();
  };

  // Closed-loop shipped notifications via Buzz OS notifications when a followed or
  // reported card moves into Done on a subsequent refresh.
  let shippedCategory = null;
  try {
    shippedCategory = notificationsService?.register?.({ id: "roadmap-shipped", label: "Black 4 Roadmap shipped" }) ?? null;
  } catch { shippedCategory = null; }
  const shippedSeen = { generation: null, started: false, doneIds: new Set() };
  const notifyShippedItems = (generation, items) => {
    if (!shippedCategory) return;
    if (shippedSeen.generation !== generation) {
      shippedSeen.generation = generation;
      shippedSeen.started = false;
      shippedSeen.doneIds = new Set();
    }
    const newlyShipped = [];
    for (const item of items) {
      if (item.column !== "done") continue;
      if (shippedSeen.started && !shippedSeen.doneIds.has(item.id)) newlyShipped.push(item);
      shippedSeen.doneIds.add(item.id);
    }
    if (!shippedSeen.started) { shippedSeen.started = true; return; }
    for (const item of newlyShipped.slice(0, 3)) {
      try {
        Promise.resolve(shippedCategory.submit({
          sourceKey: `roadmap-shipped:${item.id}`,
          title: "Shipped on Black 4 Roadmap",
          body: item.title,
          target: { version: 1, kind: "page", pluginId: PLUGIN, pageId: "board" },
        })).catch(() => {});
      } catch {}
    }
  };

  // Scoped keyboard shortcuts (J/K, /, C, 1-4, Esc) bound when Roadmap is active.
  let boardFocused = false;
  let boardCommands = {};
  const onRoadmapPage = () => {
    try {
      const target = navigationService?.snapshot?.()?.entry?.target;
      return target?.kind === "page" && target.pluginId === PLUGIN && target.pageId === "board";
    } catch { return false; }
  };
  const shortcutsLive = () => (boardFocused || onRoadmapPage()) && !typing() && !boardCommands.modalOpen;
  const registerShortcut = (id, title, binding, run, ready) => {
    try {
      shortcutsService?.register?.({
        id: `roadmap.${id}`, title, binding, run,
        when: () => shortcutsLive() && (!ready || ready()),
      });
    } catch {}
  };
  registerShortcut("next", "Next roadmap card", [{ key: "j" }, { key: "ArrowDown" }], () => boardCommands.next?.(), () => !!boardCommands.next);
  registerShortcut("previous", "Previous roadmap card", [{ key: "k" }, { key: "ArrowUp" }], () => boardCommands.previous?.(), () => !!boardCommands.previous);
  registerShortcut("search", "Search roadmap", { key: "/" }, () => boardCommands.focusSearch?.(), () => !!boardCommands.focusSearch);
  registerShortcut("new", "New roadmap card", { key: "c" }, () => boardCommands.newCard?.(), () => !!boardCommands.newCard);
  registerShortcut("col-now", "Move card to Now", { key: "1" }, () => boardCommands.moveSelected?.("now"), () => !!boardCommands.moveSelected);
  registerShortcut("col-next", "Move card to Next", { key: "2" }, () => boardCommands.moveSelected?.("next"), () => !!boardCommands.moveSelected);
  registerShortcut("col-later", "Move card to Later", { key: "3" }, () => boardCommands.moveSelected?.("later"), () => !!boardCommands.moveSelected);
  registerShortcut("col-done", "Move card to Done", { key: "4" }, () => boardCommands.moveSelected?.("done"), () => !!boardCommands.moveSelected);
  registerShortcut("close", "Close card inspector", { key: "Escape" }, () => boardCommands.closeInspector?.(), () => !!boardCommands.closeInspector);

  function FeedbackForm({ bridge, identity, close, initial = { title: "", details: "" }, onSubmitted }) {
    const engagement = hasEngagement(bridge);
    const [title, setTitle] = useState(initial.title ?? "");
    const [details, setDetails] = useState(initial.details ?? "");
    const [kind, setKind] = useState(initial.kind ?? "feature");
    const [impact, setImpact] = useState(initial.impact ?? "annoying");
    const [linkedCard, setLinkedCard] = useState(initial.card ?? null);
    const [votingId, setVotingId] = useState(null);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState(null);
    const request = React.useRef(null);
    const busy = React.useRef(false);
    const cached = useSyncExternalStore(subscribeProduct, readProductCache, readProductCache);

    useEffect(() => {
      if (!identity) return;
      void loadProductBoard(bridge, identity).catch(() => {});
    }, [bridge, identity]);

    const publishedCards = cached.generation === identity?.generation ? (cached.data?.cards ?? []) : [];
    const similar = !linkedCard ? findSimilarCards(publishedCards, title, details, 3) : [];

    async function voteCard(card) {
      if (!engagement || votingId) return;
      const nextVoted = !card.upvoted;
      setVotingId(card.id);
      setError("");
      try {
        const res = await bridge.call(identity, "vote_product_roadmap_card", { cardId: card.id, voted: nextVoted });
        patchCachedVote(identity.generation, card.id, res.voted, res.upvotes);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setVotingId(null);
      }
    }

    async function send(event) {
      event.preventDefault();
      if (busy.current || sent) return;
      const fields = { title: cleanTitle(title), details: cleanDetails(details) };
      if (!fields.title || !fields.details) { setError("Enter a title and describe the issue."); return; }
      busy.current = true;
      setSending(true);
      setError("");
      request.current ??= {
        id: crypto.randomUUID(),
        ...fields,
        ...(engagement ? { kind, impact, ...(linkedCard ? { cardId: linkedCard.id } : {}) } : {}),
      };
      try {
        const receipt = await bridge.call(identity, "submit_product_feedback", request.current);
        if (linkedCard && engagement) {
          const updated = publishedCards.find((c) => c.id === linkedCard.id);
          if (updated && !updated.upvoted) {
            patchCachedVote(identity.generation, linkedCard.id, true, (updated.upvotes ?? 0) + 1);
          }
        }
        setSent(receipt);
        onSubmitted?.(receipt);
      } catch (reason) { setError(errorText(reason)); }
      finally { busy.current = false; setSending(false); }
    }

    const locked = !!request.current;
    return h(Dialog, { title: "Send to Black 4", close: () => { if (!busy.current) close(); } },
      sent ? h(ui.Stack, { gap: 4 },
        h("p", { role: "status" }, "Black 4 received your feedback."),
        ui.Caption(`Report ${sent.id}`),
        engagement && ui.Note("Track its progress anytime under Black 4 Roadmap → My reports."),
        h(ui.Actions, null,
          h(ui.Button, { variant: "prominent", onClick: () => { close(); void openBoard(); } }, "Open Black 4 Roadmap"),
          h(ui.Button, { variant: "outline", onClick: close }, "Done")))
        : h(ui.Stack, { as: "form", gap: 4, onSubmit: send },
          ui.Note("Black 4 staff will receive only the title, details, and tags shown here. Private chats and credentials are never included."),
          engagement && h(ui.Stack, { gap: 2 },
            h(ui.Tabs, {
              variant: "segmented", label: "Feedback category", value: kind,
              items: FEEDBACK_KINDS.map((item) => ({ value: item.id, label: item.label })),
              onChange: (next) => { if (!locked) setKind(next); },
            }),
            h(ui.Tabs, {
              variant: "segmented", label: "Impact", value: impact,
              items: FEEDBACK_IMPACTS.map((item) => ({ value: item.id, label: item.label })),
              onChange: (next) => { if (!locked) setImpact(next); },
            })),
          linkedCard && h(ui.Notice, { title: `Adding context to: ${linkedCard.title}` },
            h(ui.Actions, null,
              h(ui.Badge, { tone: linkedCard.column === "done" ? "success" : "neutral" }, columnName(linkedCard.column)),
              !locked && h(ui.Button, { size: "sm", variant: "outline", onClick: () => setLinkedCard(null) }, "Detach"))),
          h(ui.Input, { "aria-label": "Title", placeholder: "Short summary of the bug or request", value: title, maxLength: 160,
            disabled: locked, onChange: (event) => setTitle(event.target.value), autoFocus: true }),
          h(ui.TextField, { label: "What happened?", value: details, maxLength: 1600, rows: 4,
            placeholder: "Expected vs. observed behavior (no credentials or private links)",
            disabled: locked, onChange: setDetails }),
          similar.length > 0 && h(ui.Stack, { gap: 2 },
            h(ui.SectionTitle, { title: "Already on Black 4's roadmap?", subtitle: "Upvote an existing item or attach your details instead of filing a duplicate." }),
            h(ui.Group, null, ...similar.map((card) => h(ui.Row, {
              key: card.id,
              title: card.title,
              description: `${columnName(card.column)}${card.upvotes ? ` · ${card.upvotes} ${card.upvotes === 1 ? "supporter" : "supporters"}` : ""}`,
              trailing: h(ui.Actions, null,
                engagement && h(ui.Button, {
                  size: "sm",
                  variant: card.upvoted ? "prominent" : "outline",
                  loading: votingId === card.id,
                  onClick: () => voteCard(card),
                }, card.upvoted ? `Following · ${card.upvotes}` : `+1${card.upvotes ? ` · ${card.upvotes}` : ""}`),
                engagement && !locked && h(ui.Button, {
                  size: "sm", variant: "subtle", onClick: () => setLinkedCard(card),
                }, "Attach details")),
            })))),
          error && ui.ErrorLine(error),
          h(ui.Actions, null, h(ui.Button, { variant: "prominent", type: "submit", loading: sending },
            request.current && error ? "Retry send" : linkedCard ? "Send & attach to card" : "Send to Black 4"),
          h(ui.Button, { onClick: close, disabled: sending }, "Close"))));
  }

  function FeedbackFromMessage({ message, close }) {
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const draft = parseFeedbackDraft(message.content);
    const initial = draft ? { title: draft.title, details: draft.details, kind: draft.kind, impact: draft.impact } : undefined;
    return identity ? h(FeedbackForm, { key: identity.generation, bridge, identity, close, initial })
      : h(Dialog, { title: "Send to Black 4", close }, ui.Note("Sign in to Black 4 to send feedback."),
        bridge && h(bridge.SignInPrompt));
  }

  function FeedbackDraftCard({ message }) {
    const draft = parseFeedbackDraft(message?.content);
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const cached = useSyncExternalStore(subscribeProduct, readProductCache, readProductCache);
    const [open, setOpen] = useState(false);
    const [voting, setVoting] = useState(false);
    const [error, setError] = useState("");
    const [submittedId, setSubmittedId] = useState(null);

    useEffect(() => {
      if (!draft || !bridge || !identity) return;
      void loadProductBoard(bridge, identity).catch(() => {});
    }, [bridge, identity, Boolean(draft)]);

    if (!draft || !bridge) return null;
    const engagement = hasEngagement(bridge);
    const publishedCards = identity && cached.generation === identity.generation ? (cached.data?.cards ?? []) : [];
    const match = findSimilarCards(publishedCards, draft.title, draft.details, 1)[0] ?? null;

    async function quickVote() {
      if (!match || !identity || !engagement || voting) return;
      setVoting(true);
      setError("");
      try {
        const res = await bridge.call(identity, "vote_product_roadmap_card", { cardId: match.id, voted: !match.upvoted });
        patchCachedVote(identity.generation, match.id, res.voted, res.upvotes);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setVoting(false);
      }
    }

    const subtitle = submittedId
      ? `Sent to Black 4 · Report ${submittedId.slice(0, 8)}`
      : match
        ? `Already on roadmap · ${columnName(match.column)}${match.upvotes ? ` · ${match.upvotes} ${match.upvotes === 1 ? "supporter" : "supporters"}` : ""}`
        : `${kindLabel(draft.kind)} · ${impactLabel(draft.impact)} · ${previewText(draft.details)}`;

    return h(React.Fragment, null,
      h(ui.MessageCard, { label: "Black 4 feedback draft" },
        identity
          ? h(ui.MessageRow, {
              title: draft.title,
              subtitle,
              actions: [
                match && engagement && h(ui.Button, {
                  key: "vote", size: "sm", variant: match.upvoted ? "subtle" : "outline", loading: voting, onClick: quickVote,
                }, match.upvoted ? "Following" : "+1 existing"),
                h(ui.Button, {
                  key: "send", size: "sm", variant: submittedId ? "outline" : "prominent",
                  onClick: () => setOpen(true),
                }, submittedId ? "Send again" : "Review & send to Black 4"),
              ].filter(Boolean),
            })
          : h(ui.MessageRow, {
              title: draft.title,
              subtitle: "Sign in to Black 4 to review and send this feedback.",
              actions: h(bridge.SignInPrompt),
            }),
        error && ui.ErrorLine(error)),
      open && identity && h(FeedbackForm, {
        key: `${identity.generation}:${match?.id ?? ""}`,
        bridge, identity,
        initial: { title: draft.title, details: draft.details, kind: draft.kind, impact: draft.impact, card: match ?? undefined },
        onSubmitted: (receipt) => setSubmittedId(receipt.id),
        close: () => setOpen(false),
      }));
  }

  function cardMeta(card, session, demandCount = 0) {
    const items = [];
    if (card.shippedAt) items.push(h(ui.TonePill, { key: "shipped", tone: "teal" }, `Shipped ${formatShortDate(card.shippedAt)}`));
    if (demandCount > 0) items.push(h(ui.TonePill, {
      key: "demand", tone: "cyan", srSuffix: demandCount === 1 ? "customer" : "customers",
    }, `+${demandCount}`));
    if (card.work) items.push(h(ui.TonePill, { key: "work", tone: "teal" }, "Work chat"));
    if (card.source) items.push(h(ui.TonePill, { key: "source", tone: "neutral" }, channelLabel(session, card.source.channel) || "Source"));
    else if (card.privateSource) items.push(h(ui.TonePill, { key: "private", tone: "violet" }, "Private capture"));
    return items.length ? items : undefined;
  }

  function cardRowMeta(card, session, demandCount = 0) {
    const parts = [];
    if (demandCount > 0) parts.push(`+${demandCount} ${demandCount === 1 ? "customer" : "customers"}`);
    else if (card.upvotes > 0) parts.push(`+${card.upvotes}`);
    if (card.shippedAt) parts.push(`Shipped ${formatShortDate(card.shippedAt)}`);
    if (card.work) parts.push("Work chat");
    else if (card.source) parts.push(channelLabel(session, card.source.channel) || "Source");
    else if (card.privateSource) parts.push("Private capture");
    return parts.length ? parts.join(" · ") : undefined;
  }

  function stepFor(ordered, selectedId, onSelect) {
    if (!selectedId || !ordered.length) return undefined;
    const index = ordered.findIndex((item) => item.id === selectedId);
    if (index < 0) return undefined;
    return {
      position: index + 1,
      total: ordered.length,
      previous: index > 0 ? () => onSelect(ordered[index - 1].id) : undefined,
      next: index < ordered.length - 1 ? () => onSelect(ordered[index + 1].id) : undefined,
    };
  }

  function CardInspector({
    card, target, roadmapName, canWrite, step, onBack, onClose, refresh, onFeedback,
    demandCount = 0, publishedState = null, linkedReports = [], onVote, voting = false,
  }) {
    const [section, setSection] = useState("overview");
    const [editing, setEditing] = useState(false);
    const [editTitle, setEditTitle] = useState(card.title);
    const [editDetails, setEditDetails] = useState(card.details);
    const [editColumn, setEditColumn] = useState(card.column);
    const [editorSource, setEditorSource] = useState(false);
    const [editorLinkOpen, setEditorLinkOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const inFlight = React.useRef(false);

    useEffect(() => {
      setEditTitle(card.title);
      setEditDetails(card.details);
      setEditColumn(card.column);
    }, [card.id, card.title, card.details, card.column]);

    async function perform(run) {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setError("");
      try { await run(); }
      catch (reason) { setError(errorText(reason)); }
      finally { inFlight.current = false; setBusy(false); }
    }

    function saveEdit(event) {
      event?.preventDefault?.();
      if (!cleanTitle(editTitle)) { setError("Enter a title."); return; }
      void perform(async () => {
        await target.store.update(card.id, (latest) => {
          if (latest.title !== card.title || latest.details !== card.details || latest.column !== card.column)
            throw new Error("A teammate changed this card. Refresh to edit the latest version.");
          return { ...latest, title: cleanTitle(editTitle), details: cleanDetails(editDetails), column: editColumn };
        });
        await refresh();
        setEditing(false);
      });
    }

    const privateLink = target && card.privateSource ? target.origins.read(card.id) : undefined;
    const source = card.source ?? privateLink;
    const sourceName = source && target ? channelLabel(target.session, source.channel) : "";
    const needsTitle = !!target && card.privateSource && card.title === PRIVATE_TITLE;
    const canEmbedThread = !!(target?.session && card.work && HostThread);
    const totalRequests = demandCount || card.upvotes || 0;

    const header = h(ui.PanelHeader, {
      title: editing ? "Edit card" : columnName(card.column),
      lead: editing ? undefined : [
        h(ui.TonePill, { key: "stage", tone: columnTone(card.column), dot: true }, columnName(card.column)),
        step ? h(ui.IconButton, { key: "prev", label: "Previous card", glyph: "up", disabled: !step.previous, onClick: step.previous }) : null,
        step ? h(ui.IconButton, { key: "next", label: "Next card", glyph: "down", disabled: !step.next, onClick: step.next }) : null,
      ].filter(Boolean),
      navigation: onBack ? h(ui.IconButton, { label: "Back to roadmap", glyph: "back", large: true, onClick: onBack }) : null,
      actions: [
        canWrite && !editing ? h(ui.Button, { key: "edit", size: "sm", variant: "subtle", disabled: busy, onClick: () => { setSection("overview"); setEditing(true); } }, "Edit") : null,
        onClose ? h(ui.IconButton, { key: "close", label: "Close card", glyph: "x", onClick: onClose }) : null,
      ].filter(Boolean),
    });

    const subbar = !editing && canEmbedThread
      ? h(ui.Toolbar, { flush: true }, h(ui.Tabs, {
          label: "Card view", value: section,
          items: [{ value: "overview", label: "Overview" }, { value: "work", label: "Work chat" }],
          onChange: setSection,
        }))
      : null;

    if (editing) {
      const formBody = h(ui.PanelBody, null,
        h(ui.Stack, { as: "form", gap: 4, onSubmit: saveEdit },
          h(ui.Input, {
            "aria-label": "Title", placeholder: "Title", value: editTitle, maxLength: 160, autoFocus: true,
            onChange: (event) => setEditTitle(event.target.value),
          }),
          HostDocumentEditor
            ? h(ui.Stack, { gap: 2 },
                ui.Caption("Context (Markdown · Cmd+Enter to save)"),
                h(HostDocumentEditor, {
                  value: editDetails,
                  onChange: setEditDetails,
                  source: editorSource,
                  onSourceChange: setEditorSource,
                  linkOpen: editorLinkOpen,
                  onLinkOpenChange: setEditorLinkOpen,
                  editing: true,
                  disabled: busy,
                  maxLength: 1600,
                  onSave: saveEdit,
                  label: "Context",
                  placeholder: "Add context, links, or notes…",
                }))
            : h(ui.TextField, {
                label: "Context", optional: true, rows: 6, maxLength: 1600,
                value: editDetails, onChange: setEditDetails,
              }),
          h(ui.Tabs, {
            variant: "segmented", label: "Roadmap column", value: editColumn,
            items: COLUMNS.map(({ id, label, tone }) => ({ value: id, label, tone })),
            onChange: setEditColumn,
          }),
          error && ui.ErrorLine(error)));
      const editFooter = h(ui.DecisionBar, { status: busy ? ui.Status("Saving changes") : ui.Caption("Saved to #roadmap Canvas") },
        h(ui.Button, { key: "save", variant: "prominent", loading: busy, onClick: saveEdit }, "Save changes"),
        h(ui.Button, { key: "cancel", variant: "outline", disabled: busy, onClick: () => { setError(""); setEditing(false); } }, "Cancel"));
      return h(ui.Subview, { header, footer: editFooter }, formBody);
    }

    const workFooter = target
      ? h(ui.DecisionBar, {
          status: error
            ? ui.Line(error, { role: "alert", danger: true })
            : busy
              ? ui.Status("Updating card")
              : ui.Caption(needsTitle ? "Add a shareable title first" : "J/K navigate · 1–4 move · C new"),
        },
        h(ui.Button, {
          key: "work", variant: "prominent", size: "sm", loading: busy, disabled: (!canWrite || needsTitle) && !card.work,
          onClick: () => perform(async () => {
            const destination = canWrite ? await target.startWork(card) : card.work;
            await refresh();
            await target.open(destination);
          }),
        }, card.work ? "Open work chat" : "Start work chat"))
      : (onFeedback || onVote)
        ? h(ui.DecisionBar, {
            status: ui.Caption(
              card.upvotes > 0
                ? `${card.upvotes} ${card.upvotes === 1 ? "person" : "people"} following this item`
                : "Published Black 4 roadmap",
            ),
          },
          onVote && h(ui.TonePill, {
            key: "vote", tone: "cyan", size: "md", active: !!card.upvoted, loading: voting,
            onClick: () => onVote(card),
          }, card.upvoted ? `Following · ${card.upvotes ?? 1}` : `+1 · Follow${card.upvotes ? ` (${card.upvotes})` : ""}`),
          onFeedback && h(ui.Button, { key: "feedback", size: "sm", variant: "prominent", onClick: () => onFeedback(card) }, "Add context"))
        : null;

    if (section === "work" && canEmbedThread) {
      return h(ui.Subview, { header, footer: workFooter },
        subbar,
        h(ui.Fill, null, h(HostThread, {
          key: card.work.id,
          session: target.session,
          scope: target.session.scope,
          channelId: card.work.channel,
          channelName: (roadmapName || "roadmap").replace(/^#/, ""),
          messageId: card.work.id,
        })));
    }

    const demandPills = [
      totalRequests > 0 && h(ui.TonePill, { key: "req", tone: "cyan" }, `+${totalRequests} ${totalRequests === 1 ? "customer request" : "customer requests"}`),
      linkedReports.length > 0 && h(ui.TonePill, { key: "rep", tone: "magenta" }, `${linkedReports.length} linked ${linkedReports.length === 1 ? "report" : "reports"}`),
      publishedState === "published" && h(ui.TonePill, { key: "pub", tone: "teal" }, "Published to customers"),
      publishedState === "draft" && h(ui.TonePill, { key: "draft", tone: "amber" }, "Draft · Not published"),
      card.shippedAt && h(ui.TonePill, { key: "ship", tone: "teal" }, `Shipped ${formatShortDate(card.shippedAt)}`),
    ].filter(Boolean);

    const overviewBody = h(ui.PanelBody, null,
      h(ui.Stack, { gap: 4 },
        ui.Title(card.title),
        canWrite && target && h(ui.Tabs, {
          variant: "segmented", label: "Roadmap column", value: card.column,
          items: COLUMNS.map(({ id, label, tone }) => ({ value: id, label, tone })),
          onChange: (column) => perform(async () => {
            if (card.column === column) return;
            await target.store.update(card.id, (current) => current.column === column ? current : { ...current, column });
            await refresh();
          }),
        }),
        demandPills.length > 0 && h(ui.ChipRow, null, ...demandPills),
        needsTitle && h(ui.Notice, { title: "Private capture" },
          ui.Note("Edit the card with a customer-safe title before publishing or starting a work chat.")),
        h(ui.ContextBox, { label: "Context" },
          card.details
            ? h(CardMarkdown, { content: card.details, session: target?.session })
            : ui.Note(canWrite ? "No context added yet. Select Edit to add details or links." : "No additional context.")),
        (source || target) && h(ui.ContextBox, { label: "Linked conversation", inset: false, padded: false },
          h(ui.Group, null,
            source && h(ui.Row, {
              title: privateLink ? "Private source" : (sourceName || "Source conversation"),
              description: privateLink ? "Stored only on this device" : "Original discussion thread in Buzz",
              trailing: h(ui.Button, {
                size: "sm", variant: "subtle", disabled: busy,
                onClick: () => perform(() => target.open(source)),
              }, "Open thread →"),
            }),
            target && h(ui.Row, {
              title: "Work chat",
              description: card.work ? `Active thread in ${roadmapName || "#roadmap"}` : "No work thread started yet",
              trailing: card.work && canEmbedThread
                ? h(ui.Button, { size: "sm", variant: "subtle", onClick: () => setSection("work") }, "View chat")
                : null,
            }))),
        linkedReports.length > 0 && h(ui.ContextBox, {
          label: "Linked customer feedback", trailing: linkedReports.length, inset: false, padded: false,
        }, h(ui.Group, null, ...linkedReports.map((item) => h(ui.Row, {
          key: item.id,
          title: item.title,
          description: previewText(item.details),
          trailing: h(ui.TonePill, { tone: impactTone(item.impact) }, `${kindLabel(item.kind)} · ${impactLabel(item.impact)}`),
        }))))));

    return h(ui.Subview, { header, footer: workFooter }, subbar, overviewBody);
  }

  function CardsWorkspace({
    label, cards, session, canWrite, layout, query, columnFilter, onColumnFilter,
    selected, onSelect, onAddInColumn, onMoveCard, onVote, votingId, demandByRawId, publishedIds, detail,
  }) {
    const [dragId, setDragId] = useState(null);
    const [dropCol, setDropCol] = useState(null);
    const [dropBeforeId, setDropBeforeId] = useState(null);
    const matched = searchCards(cards, query);
    const counts = Object.fromEntries(COLUMNS.map(({ id }) => [id, 0]));
    for (const card of matched) counts[card.column] = (counts[card.column] ?? 0) + 1;

    if (layout === "list") {
      const visible = columnFilter === "all" ? matched : matched.filter((card) => card.column === columnFilter);
      const stageTabs = h(ui.Tabs, {
        label: "Filter by stage", value: columnFilter,
        items: [
          { value: "all", label: `All · ${matched.length}` },
          ...COLUMNS.map((col) => ({ value: col.id, label: `${col.label} · ${counts[col.id]}`, tone: col.tone })),
        ],
        onChange: onColumnFilter,
      });
      const tableCols = [
        {
          key: "title", label: "Card", wrap: true,
          render: (card) => {
            const summary = previewText(card.details);
            const clipped = summary.length > 110 ? `${summary.slice(0, 108).trimEnd()}…` : summary;
            return ui.Lines(
              ui.Strong(card.title),
              clipped
                ? ui.Caption(clipped)
                : card.privateSource ? ui.Caption("Private capture — edit to add a shareable title") : null,
            );
          },
        },
        {
          key: "column", label: "Stage", width: "6.25rem",
          render: (card) => h(ui.TonePill, { tone: columnTone(card.column), dot: true }, columnName(card.column)),
        },
        {
          key: "demand", label: "Demand", width: "5.25rem", numeric: true,
          render: (card) => {
            const count = demandByRawId?.get(card.id) ?? card.upvotes ?? 0;
            if (count <= 0) return ui.Caption("—");
            return h(ui.TonePill, { tone: "cyan", srSuffix: count === 1 ? "customer" : "customers" }, `+${count}`);
          },
        },
        {
          key: "chat", label: "Chat", width: "9.5rem",
          render: (card) => {
            if (card.source) return h(ui.TonePill, { tone: "neutral" }, channelLabel(session, card.source.channel) || "Source");
            if (card.work) return h(ui.TonePill, { tone: "teal" }, "Work chat");
            if (card.privateSource) return h(ui.TonePill, { tone: "violet" }, "Private");
            return ui.Caption("—");
          },
        },
        {
          key: "status", label: "Status", width: "6.75rem",
          render: (card) => {
            if (card.shippedAt) return h(ui.TonePill, { tone: "teal" }, `Shipped ${formatShortDate(card.shippedAt)}`);
            if (publishedIds) return publishedIds.has(card.id)
              ? h(ui.TonePill, { tone: "teal" }, "Published")
              : ui.Caption("Draft");
            return ui.Caption(card.column === "done" ? "Done" : "Active");
          },
        },
      ];
      const listContent = h(ui.Stack, { gap: 4 },
        stageTabs,
        visible.length
          ? h(ui.ContextBox, { inset: false, padded: false },
              h(ui.DataTable, {
                label, columns: tableCols, rows: visible, selectedId: selected,
                onSelect: (card) => onSelect(card.id),
                onActivate: (card) => onSelect(card.id),
              }))
          : h(ui.EmptyState, {
              glyph: "route",
              title: query ? "No matching cards" : "No cards in this stage",
              description: query ? "Try another keyword or clear the search filter." : "Add a card or pick another stage.",
              frame: "none",
            }));
      return h(ui.BoardWorkspace, { label, board: listContent, detail, showing: !!detail });
    }

    const canDrag = !!(canWrite && onMoveCard);
    const board = query && !matched.length
      ? h(ui.EmptyState, {
          glyph: "route",
          title: "No matching cards",
          description: "Try a different keyword or clear the search filter.",
          frame: "none",
        })
      : h(ui.BoardColumns, { label }, COLUMNS.map((column) => {
          const items = matched.filter((card) => card.column === column.id);
          return h(ui.BoardColumn, {
            key: column.id,
            label: column.label,
            tone: column.tone,
            glyph: column.glyph,
            count: items.length,
            dropActive: canDrag && dropCol === column.id && !dropBeforeId,
            onDragOver: canDrag ? (event) => {
              event.preventDefault();
              if (dropCol !== column.id) setDropCol(column.id);
              if (dropBeforeId !== null) setDropBeforeId(null);
            } : undefined,
            onDragLeave: canDrag ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setDropCol((prev) => prev === column.id ? null : prev);
              }
            } : undefined,
            onDrop: canDrag ? (event) => {
              event.preventDefault();
              const movedId = dragId || event.dataTransfer?.getData?.("text/plain");
              setDragId(null);
              setDropCol(null);
              setDropBeforeId(null);
              if (movedId) void onMoveCard(movedId, column.id, null);
            } : undefined,
            action: canWrite && onAddInColumn
              ? h(ui.IconButton, { label: `Add card to ${column.label}`, glyph: "plus", onClick: () => onAddInColumn(column.id) })
              : null,
          }, items.map((card, index) => {
            const demandCount = demandByRawId?.get(card.id) ?? 0;
            const isPrivateUntitled = !!(card.privateSource && card.title === PRIVATE_TITLE);
            let trailing = null;
            if (canDrag) {
              const menuItems = [
                ...COLUMNS.filter((c) => c.id !== card.column).map((c) => ({
                  label: `Move to ${c.label}`,
                  onSelect: () => onMoveCard(card.id, c.id, null),
                })),
                ...(index > 0 ? [{ label: "Move up", onSelect: () => onMoveCard(card.id, card.column, items[index - 1].id) }] : []),
                ...(index < items.length - 1 ? [{
                  label: "Move down",
                  onSelect: () => onMoveCard(card.id, card.column, items[index + 2]?.id ?? null),
                }] : []),
              ];
              trailing = h(ui.Menu, { label: `Actions for ${card.title}`, variant: "ghost", items: menuItems });
            } else if (onVote) {
              trailing = h(ui.TonePill, {
                tone: "cyan",
                active: !!card.upvoted,
                loading: votingId === card.id,
                "aria-label": card.upvoted ? `Remove vote from ${card.title}` : `Upvote ${card.title}`,
                onClick: () => onVote(card),
              }, card.upvotes ? `▲ +${card.upvotes}` : "+1");
            }
            return h(ui.BoardCard, {
              key: card.id,
              title: card.title,
              variant: isPrivateUntitled ? "private" : "default",
              summary: previewText(card.details) || (isPrivateUntitled ? "Captured from private thread · Needs customer-safe title before publish." : ""),
              meta: cardMeta(card, session, demandCount),
              trailing,
              selected: selected === card.id,
              draggable: canDrag,
              dropBefore: canDrag && dropBeforeId === card.id && dragId !== card.id,
              onDragStart: canDrag ? (event) => {
                setDragId(card.id);
                try { event.dataTransfer?.setData?.("text/plain", card.id); } catch {}
              } : undefined,
              onDragEnd: canDrag ? () => { setDragId(null); setDropCol(null); setDropBeforeId(null); } : undefined,
              onDragOver: canDrag ? (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (dropCol !== column.id) setDropCol(column.id);
                if (dropBeforeId !== card.id) setDropBeforeId(card.id);
              } : undefined,
              onDragLeave: canDrag ? () => {
                setDropBeforeId((prev) => prev === card.id ? null : prev);
              } : undefined,
              onDrop: canDrag ? (event) => {
                event.preventDefault();
                event.stopPropagation();
                const movedId = dragId || event.dataTransfer?.getData?.("text/plain");
                setDragId(null);
                setDropCol(null);
                setDropBeforeId(null);
                if (movedId && movedId !== card.id) void onMoveCard(movedId, column.id, card.id);
              } : undefined,
              onOpen: () => onSelect(card.id),
            });
          }));
        }));

    return h(ui.BoardWorkspace, { label, board, detail, showing: !!detail });
  }

  function LinkCardDialog({ cards, report, onLink, close }) {
    const [query, setQuery] = useState("");
    const [linkingId, setLinkingId] = useState(null);
    const [error, setError] = useState("");
    const allCards = cards ?? [];
    const matches = query.trim()
      ? searchCards(allCards, query).slice(0, 12)
      : (() => {
          const suggested = report ? findSimilarCards(allCards, report.title, report.details, 5) : [];
          const seen = new Set(suggested.map((card) => card.id));
          return [...suggested, ...allCards.filter((card) => !seen.has(card.id))].slice(0, 12);
        })();

    async function pick(card) {
      if (linkingId) return;
      setLinkingId(card.id);
      setError("");
      try {
        await onLink(card);
        close();
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setLinkingId(null);
      }
    }

    return h(Dialog, { title: "Link report to existing card", close: () => { if (!linkingId) close(); } },
      h(ui.Stack, { gap: 4 },
        ui.Note("Links this customer report to the chosen card, increments its demand count, and keeps the customer updated in My reports."),
        h(ui.SearchField, { label: "Search roadmap cards", placeholder: "Search cards…", value: query, onChange: setQuery, width: "100%" }),
        matches.length > 0
          ? h(ui.Group, null, ...matches.map((card) => h(ui.Row, {
              key: card.id,
              title: card.title,
              description: `${columnName(card.column)}${card.details ? ` · ${previewText(card.details).slice(0, 90)}` : ""}`,
              trailing: h(ui.Button, {
                size: "sm", variant: "prominent", loading: linkingId === card.id, disabled: !!linkingId && linkingId !== card.id,
                onClick: () => pick(card),
              }, "Link"),
            })))
          : h(ui.EmptyState, { glyph: "route", title: "No matching cards", description: "Try a shorter keyword or clear the search.", frame: "none" }),
        error && ui.ErrorLine(error),
        h(ui.Actions, null, h(ui.Button, { variant: "outline", disabled: !!linkingId, onClick: close }, "Cancel"))));
  }

  function StaffFeedbackWorkspace({ bridge, identity, target, cards, onAdded }) {
    const engagement = hasEngagement(bridge);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [selected, setSelected] = useState(null);
    const [adding, setAdding] = useState(false);
    const [linking, setLinking] = useState(false);
    const [dismissing, setDismissing] = useState(false);
    const alive = React.useRef(true);
    const refresh = React.useCallback(async () => {
      try {
        const inbox = await bridge.call(identity, "read_product_feedback");
        if (alive.current) {
          setData(inbox);
          setError("");
          setFeedbackBadgeCount(identity.generation, inbox.totalUntriaged ?? inbox.reports?.length ?? 0);
        }
      } catch (reason) {
        if (alive.current) setError(errorText(reason));
      }
    }, [bridge, identity]);
    useEffect(() => { alive.current = true; void refresh(); return () => { alive.current = false; }; }, [refresh]);

    const reports = data?.reports ?? [];
    const activeId = selected && reports.some((item) => item.id === selected) ? selected : reports[0]?.id ?? null;
    const report = reports.find((item) => item.id === activeId);

    async function dismiss() {
      if (!report) return;
      setDismissing(true);
      try {
        await bridge.call(identity, "triage_product_feedback", { id: report.id, outcome: "dismissed" });
        setSelected(null);
        await refresh();
      } catch (reason) { setError(errorText(reason)); }
      finally { setDismissing(false); }
    }

    let list;
    if (error && !data) list = h(ui.Failure, { message: error, retry: refresh });
    else if (!data) list = h(ui.Skeleton, { layout: "list" });
    else if (!reports.length) list = h(ui.EmptyState, {
      glyph: "inbox", title: "No customer reports",
      description: "Reports customers send from their Buzz communities will appear here for triage.",
      frame: "none",
    });
    else list = h(ui.Stack, { gap: 4 },
      h(ui.ListGroup, { label: "Customer reports", count: data.totalUntriaged ?? reports.length, spaced: true },
        ...reports.map((item) => h(ui.BoardCard, {
          key: item.id,
          eyebrow: [
            h(ui.TonePill, { key: "tag", tone: impactTone(item.impact) }, `${kindLabel(item.kind)} · ${impactLabel(item.impact)}`),
            item.receivedAt ? ui.Caption(formatShortDate(item.receivedAt)) : null,
          ].filter(Boolean),
          title: item.title,
          summary: previewText(item.details),
          meta: [
            item.reporter && h(ui.TonePill, { key: "who", tone: "neutral" }, item.reporter),
            item.linkedCardId && h(ui.TonePill, { key: "att", tone: "teal" }, "Attached"),
          ].filter(Boolean),
          selected: item.id === activeId,
          onOpen: () => setSelected(item.id),
        }))),
      data.more && ui.Note("More reports will appear as you triage these."));

    const detail = (narrow) => report
      ? h(ui.Subview, {
          header: h(ui.PanelHeader, {
            title: "Customer report",
            lead: h(ui.TonePill, { tone: impactTone(report.impact), dot: true }, `${kindLabel(report.kind)} · ${impactLabel(report.impact)}`),
            navigation: narrow && selected ? h(ui.IconButton, { label: "Back to reports", glyph: "back", large: true, onClick: () => setSelected(null) }) : null,
            actions: [h(ui.IconButton, { key: "refresh", label: "Refresh feedback", glyph: "refresh", onClick: refresh })],
          }),
          footer: h(ui.DecisionBar, {
            status: error ? ui.Line(error, { role: "alert", danger: true }) : ui.Caption(`Reported by ${report.reporter}`),
          },
          h(ui.Button, { key: "add", size: "sm", variant: "prominent", disabled: dismissing, onClick: () => setAdding(true) }, "Add to roadmap"),
          engagement && h(ui.Button, { key: "link", size: "sm", variant: "outline", disabled: dismissing, onClick: () => setLinking(true) }, "Link to existing card"),
          report.state === "new" && h(ui.Button, { key: "dismiss", size: "sm", variant: "subtle", loading: dismissing, onClick: dismiss }, "Dismiss")),
        },
        h(ui.PanelBody, null,
          h(ui.Stack, { gap: 4 },
            ui.Title(report.title),
            h(ui.ChipRow, null,
              h(ui.TonePill, { tone: impactTone(report.impact) }, `${kindLabel(report.kind)} · ${impactLabel(report.impact)}`),
              h(ui.TonePill, { tone: "neutral" }, report.reporter),
              report.receivedAt && h(ui.TonePill, { tone: "neutral" }, formatShortDate(report.receivedAt)),
              report.linkedCardId && h(ui.TonePill, { tone: "teal" }, "Customer attached to card")),
            h(ui.ContextBox, { label: "Report details" },
              h(CardMarkdown, { content: report.details, session: target?.session })))))
      : h(ui.EmptyState, { glyph: "inbox", title: reports.length ? "Choose a report" : "Inbox clear", frame: "none" });

    return h(React.Fragment, null,
      h(ui.Split, { key: "split", label: "Customer feedback", list, detail, showing: !!selected }),
      linking && report && h(LinkCardDialog, {
        key: "link-dialog",
        cards: cards ?? [],
        report,
        close: () => setLinking(false),
        onLink: async (pickedCard) => {
          if (!staffBoard(target, identity)) throw new Error("Open the Black 4 roadmap again.");
          await bridge.call(identity, "triage_product_feedback", {
            id: report.id, outcome: "linked", rawCardId: pickedCard.id,
          });
          setSelected(null);
          await refresh();
          await onAdded?.();
        },
      }),
      adding && report && h(CardForm, {
        key: "add-form",
        title: "Add feedback to roadmap", initial: { title: report.title, details: report.details },
        note: "Edit the title and context customers can see when the board is published.",
        submitLabel: "Add card", close: () => setAdding(false),
        save: async (fields) => {
          if (!staffBoard(target, identity)) throw new Error("Open the Black 4 roadmap again.");
          const held = await bridge.call(identity, "triage_product_feedback", { id: report.id, outcome: "adding" });
          if (held.outcome === "added") return;
          const created = await target.store.add({ ...fields, feedbackId: report.id });
          await bridge.call(identity, "triage_product_feedback", {
            id: report.id, outcome: "added",
            ...(engagement && created?.id ? { rawCardId: created.id } : {}),
          });
        },
        onDone: async () => { setAdding(false); setSelected(null); await refresh(); await onAdded?.(); },
      }));
  }

  function MyReportsWorkspace({ bridge, identity, onOpenCard, onNewFeedback }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [selected, setSelected] = useState(null);
    const alive = React.useRef(true);
    const refresh = React.useCallback(async () => {
      if (!identity) return;
      try {
        const res = await bridge.call(identity, "read_my_product_feedback");
        if (alive.current) {
          setData(res);
          setError("");
          const shippedCards = (res.reports ?? []).map((r) => r.card).filter((c) => c && c.column === "done");
          notifyShippedItems(identity.generation, shippedCards);
        }
      } catch (reason) {
        if (alive.current) setError(errorText(reason));
      }
    }, [bridge, identity]);
    useEffect(() => { alive.current = true; void refresh(); return () => { alive.current = false; }; }, [refresh]);

    const reports = data?.reports ?? [];
    const activeId = selected && reports.some((item) => item.id === selected) ? selected : reports[0]?.id ?? null;
    const report = reports.find((item) => item.id === activeId);

    const stateLabel = (item) => {
      if (item.state === "shipped") return "Shipped";
      if (item.state === "on_roadmap") return item.card ? `On roadmap · ${columnName(item.card.column)}` : "On roadmap";
      if (item.state === "dismissed") return "Closed";
      return "Sent";
    };

    const stateTone = (item) => {
      if (item.state === "shipped") return "teal";
      if (item.state === "on_roadmap" && item.card) return columnTone(item.card.column);
      if (item.state === "on_roadmap") return "cyan";
      return "neutral";
    };

    let list;
    if (error && !data) list = h(ui.Failure, { message: error, retry: refresh });
    else if (!data) list = h(ui.Skeleton, { layout: "list" });
    else if (!reports.length) list = h(ui.EmptyState, {
      glyph: "inbox", title: "No reports sent yet",
      description: "Send a bug or feature request from here or from any message in Buzz to track it as Black 4 builds and ships it.",
      action: onNewFeedback && h(ui.Button, { variant: "prominent", onClick: onNewFeedback }, "Send to Black 4"),
      frame: "none",
    });
    else list = h(ui.ListGroup, { label: "Your reports", count: reports.length, spaced: true },
      ...reports.map((item) => h(ui.BoardCard, {
        key: item.id,
        eyebrow: [
          h(ui.TonePill, { key: "st", tone: stateTone(item), dot: true }, stateLabel(item)),
          item.receivedAt ? ui.Caption(formatShortDate(item.receivedAt)) : null,
        ].filter(Boolean),
        title: item.title,
        summary: previewText(item.details),
        meta: [
          item.kind && h(ui.TonePill, { key: "k", tone: "neutral" }, kindLabel(item.kind)),
          item.impact && h(ui.TonePill, { key: "i", tone: impactTone(item.impact) }, impactLabel(item.impact)),
        ].filter(Boolean),
        selected: item.id === activeId,
        onOpen: () => setSelected(item.id),
      })));

    const detail = (narrow) => report
      ? h(ui.Subview, {
          header: h(ui.PanelHeader, {
            title: stateLabel(report),
            lead: h(ui.TonePill, { tone: stateTone(report), dot: true }, stateLabel(report)),
            navigation: narrow && selected ? h(ui.IconButton, { label: "Back to reports", glyph: "back", large: true, onClick: () => setSelected(null) }) : null,
            actions: [h(ui.IconButton, { key: "refresh", label: "Refresh my reports", glyph: "refresh", onClick: refresh })],
          }),
          footer: report.card && onOpenCard
            ? h(ui.DecisionBar, {
                status: ui.Caption(report.card.shippedAt ? `Shipped ${formatShortDate(report.card.shippedAt)}` : `Stage: ${columnName(report.card.column)}`),
              }, h(ui.Button, { size: "sm", variant: "prominent", onClick: () => onOpenCard(report.card.id) }, "Open on roadmap"))
            : null,
        },
        h(ui.PanelBody, null,
          h(ui.Stack, { gap: 4 },
            ui.Title(report.title),
            h(ui.ChipRow, null,
              h(ui.TonePill, { tone: stateTone(report), dot: true }, stateLabel(report)),
              h(ui.TonePill, { tone: "neutral" }, kindLabel(report.kind)),
              h(ui.TonePill, { tone: impactTone(report.impact) }, impactLabel(report.impact)),
              report.receivedAt && h(ui.TonePill, { tone: "neutral" }, formatShortDate(report.receivedAt))),
            h(ui.ContextBox, { label: "Submitted details" },
              h(CardMarkdown, { content: report.details })),
            report.card && h(ui.ContextBox, { label: "Linked roadmap item", inset: false, padded: false },
              h(ui.Group, null,
                h(ui.Row, {
                  title: report.card.title,
                  description: `Tracked in ${columnName(report.card.column)}${report.card.shippedAt ? ` · Shipped ${formatShortDate(report.card.shippedAt)}` : ""}`,
                  trailing: onOpenCard && h(ui.Button, { size: "sm", variant: "subtle", onClick: () => onOpenCard(report.card.id) }, "View card →"),
                }))))))
      : h(ui.EmptyState, { glyph: "inbox", title: reports.length ? "Choose a report" : "No reports yet", frame: "none" });

    return h(ui.Split, { label: "My reports", list, detail, showing: !!selected });
  }

  function ShippedWorkspace({ cards, selected, onSelect, detail }) {
    const done = [...cards]
      .filter((card) => card.column === "done")
      .sort((a, b) => (b.shippedAt ?? "").localeCompare(a.shippedAt ?? ""));
    const list = done.length
      ? h(ui.ListGroup, { label: "Recently shipped", count: done.length, spaced: true },
          ...done.map((card) => h(ui.BoardCard, {
            key: card.id,
            eyebrow: [
              h(ui.TonePill, { key: "ship", tone: "teal" }, card.shippedAt ? `Shipped ${formatShortDate(card.shippedAt)}` : "Shipped"),
              card.upvotes > 0 ? h(ui.TonePill, { key: "up", tone: "cyan" }, `+${card.upvotes}`) : null,
            ].filter(Boolean),
            title: card.title,
            summary: previewText(card.details),
            selected: selected === card.id,
            onOpen: () => onSelect(card.id),
          })))
      : h(ui.EmptyState, {
          glyph: "sparkles", title: "Nothing shipped yet",
          description: "Completed roadmap items will appear here as Black 4 ships them.",
          frame: "none",
        });
    const fallbackDetail = h(ui.EmptyState, {
      glyph: "sparkles", title: done.length ? "Choose a shipped item" : "Changelog empty",
      description: done.length ? "Select a shipped item to read what landed." : undefined,
      frame: "none",
    });
    return h(ui.Split, {
      label: "Shipped changelog", list, showing: !!detail,
      detail: (narrow) => (typeof detail === "function" ? detail(narrow) : detail) ?? fallbackDetail,
    });
  }

  function useCommunityRoster({ target, targetBusiness = null, businesses = [] }) {
    const [, setTick] = useState(0);
    const reader = getCommunityReader();
    const collected = collectCommunityRoster({ target, communityReader: reader, targetBusiness, businesses });
    const sessionKey = collected.sessions.length;

    useEffect(() => {
      for (const [session, missing] of collected.missingBySession) {
        if (!missing.length || typeof session.profiles?.ensure !== "function") continue;
        let seen = ensuredProfileKeys.get(session);
        if (!seen) { seen = new Set(); ensuredProfileKeys.set(session, seen); }
        const fresh = missing.filter((key) => !seen.has(key));
        if (!fresh.length) continue;
        for (const key of fresh) seen.add(key);
        try { Promise.resolve(session.profiles.ensure(fresh)).catch(() => {}); } catch {}
      }
      const offs = [];
      const bump = () => setTick((n) => n + 1);
      if (typeof reader?.subscribe === "function") {
        try { const off = reader.subscribe(bump); if (typeof off === "function") offs.push(off); } catch {}
      }
      for (const session of collected.sessions) {
        if (typeof session.profiles?.subscribe === "function") {
          try { const off = session.profiles.subscribe(bump); if (typeof off === "function") offs.push(off); } catch {}
        }
      }
      return () => { for (const off of offs) { try { off(); } catch {} } };
    }, [target, targetBusiness?.id, targetBusiness?.host, reader, sessionKey]);

    return collected;
  }

  function CustomerItemForm({
    title: heading, bridge, identity, businesses, defaultBusinessId, initial, target, onSaved, close, note, submitLabel = "Save ticket",
  }) {
    const isStaff = !!identity?.staff;
    const isEdit = !!initial?.id;
    const [businessId, setBusinessId] = useState(initial?.businessId || defaultBusinessId || businesses?.[0]?.id || "");
    const [title, setTitle] = useState(initial?.title ?? "");
    const [details, setDetails] = useState(initial?.details ?? "");
    const [stage, setStage] = useState(initial?.stage ?? "later");
    const [kind, setKind] = useState(initial?.kind ?? "task");
    const [waitingOn, setWaitingOn] = useState(initial?.waitingOn ?? "black4");
    const [ownerPubkey, setOwnerPubkey] = useState(initial?.ownerPubkey ?? "");
    const [ownerName, setOwnerName] = useState(initial?.ownerName ?? "");
    const [agentPubkey, setAgentPubkey] = useState(initial?.agentPubkey ?? "");
    const [agentName, setAgentName] = useState(initial?.agentName ?? "");
    const [workstream, setWorkstream] = useState(initial?.workstream ?? "");
    const [visibility, setVisibility] = useState(initial?.visibility ?? "shared");
    const [decisionOutcome, setDecisionOutcome] = useState(initial?.decisionOutcome ?? "");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const inFlight = React.useRef(false);

    const activeBiz = businesses?.find((b) => b.id === businessId) ?? null;
    const customerLabel = activeBiz?.name || "Customer";
    const rosterState = useCommunityRoster({ target, targetBusiness: activeBiz, businesses });
    const ownerSelect = buildAssigneeOptions(rosterState.humans, ownerPubkey, ownerName, { emptyLabel: "No human owner", fallbackPrefix: "Buzz user" });
    const agentGone = !!agentPubkey && (
      rosterState.archivedKeys.has(agentPubkey.toLowerCase())
      || (rosterState.hasBusinessSession && !rosterState.missingKeys.has(agentPubkey.toLowerCase()) && !rosterState.activeAgentKeys.has(agentPubkey.toLowerCase()))
    );
    const agentSelect = buildAssigneeOptions(rosterState.agents, agentPubkey, agentName, {
      emptyLabel: "No agent", fallbackPrefix: "Agent", dropMissing: agentGone,
    });
    const effectiveAgentPubkey = agentGone ? "" : agentPubkey;
    const effectiveAgentName = agentGone ? "" : agentName;

    async function submit(event) {
      event.preventDefault();
      if (inFlight.current) return;
      const trimmedTitle = cleanTitle(title);
      if (!businessId) { setError("Choose a business for this roadmap ticket."); return; }
      if (!trimmedTitle) { setError("Enter a title."); return; }
      inFlight.current = true;
      setSaving(true);
      setError("");
      try {
        const payload = {
          businessId,
          ...(isEdit ? { id: initial.id } : {}),
          title: trimmedTitle,
          details: cleanItemDetails(details),
          stage,
          kind,
          waitingOn: stage === "done" ? "none" : waitingOn,
          ownerName: ownerName.trim().slice(0, 120),
          ...(ownerPubkey || initial?.ownerPubkey ? { ownerPubkey } : {}),
          ...(effectiveAgentPubkey || initial?.agentPubkey || effectiveAgentName.trim() || initial?.agentName
            ? { agentPubkey: effectiveAgentPubkey, agentName: effectiveAgentName.trim().slice(0, 120) }
            : {}),
          workstream: workstream.trim().slice(0, 80),
          ...(isStaff ? { visibility } : {}),
          ...(kind === "decision" || stage === "done" || decisionOutcome.trim()
            ? { decisionOutcome: decisionOutcome.trim().slice(0, 1000) }
            : {}),
          ...(!isEdit && initial?.sourceUrl ? { sourceUrl: initial.sourceUrl } : {}),
        };
        const res = await bridge.call(identity, "save_roadmap_item", payload);
        await onSaved(res?.item ?? res);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        inFlight.current = false;
        setSaving(false);
      }
    }

    return h(Dialog, { title: heading, close: () => { if (!inFlight.current) close(); } },
      h(ui.Stack, { as: "form", gap: 4, onSubmit: submit },
        note && ui.Note(note),
        !isEdit && !defaultBusinessId && businesses?.length > 1 && h(ui.Pill, {
          label: "Customer",
          value: businessId,
          options: businesses.map((b) => ({ id: b.id, label: b.name })),
          onChange: setBusinessId,
          disabled: saving,
          placeholder: "Choose business",
        }),
        h(ui.Input, {
          "aria-label": "Title", placeholder: "Short summary of the decision, blocker, or request",
          value: title, maxLength: 160, autoFocus: true, disabled: saving,
          onChange: (event) => setTitle(event.target.value),
        }),
        h(ui.TextField, {
          label: "Details", optional: true, rows: 4, maxLength: 4000,
          placeholder: "Context, next steps, or links…",
          value: details, disabled: saving, onChange: setDetails,
        }),
        h(ui.Tabs, {
          variant: "segmented", label: "Stage", value: stage,
          items: COLUMNS.map(({ id, label, tone }) => ({ value: id, label, tone })),
          onChange: setStage,
        }),
        h(ui.Actions, null,
          h(ui.Pill, {
            label: "Type", value: kind,
            options: ITEM_KINDS.map((k) => ({ id: k.id, label: k.label })),
            onChange: setKind, disabled: saving,
          }),
          stage !== "done" && h(ui.Pill, {
            label: "Waiting on", value: waitingOn,
            options: [
              { id: "black4", label: "Waiting on Black 4" },
              { id: "customer", label: `Waiting on ${customerLabel}` },
              { id: "none", label: "Not waiting" },
            ],
            onChange: setWaitingOn, disabled: saving,
          }),
          isStaff && h(ui.Pill, {
            label: "Visibility", value: visibility,
            options: VISIBILITY_OPTIONS,
            onChange: setVisibility, disabled: saving,
          })),
        h(ui.Actions, null,
          h(ui.Pill, {
            label: "Human owner",
            value: ownerSelect.value,
            options: ownerSelect.options,
            disabled: saving,
            placeholder: "No human owner",
            onChange: (nextId) => {
              const resolved = ownerSelect.resolve(nextId);
              setOwnerPubkey(resolved.pubkey);
              setOwnerName(resolved.name);
            },
          }),
          h(ui.Pill, {
            label: "Agent",
            value: agentSelect.value,
            options: agentSelect.options,
            disabled: saving,
            placeholder: "No agent",
            onChange: (nextId) => {
              const resolved = agentSelect.resolve(nextId);
              setAgentPubkey(resolved.pubkey);
              setAgentName(resolved.name);
            },
          }),
          h(ui.Input, {
            "aria-label": "Workstream", placeholder: "Area e.g. CRM, Sales (optional)", value: workstream, maxLength: 80,
            width: "12rem", disabled: saving, onChange: (event) => setWorkstream(event.target.value),
          })),
        (kind === "decision" || stage === "done") && h(ui.TextField, {
          label: "Decision outcome", optional: true, rows: 2, maxLength: 1000,
          placeholder: "What was decided or resolved…",
          value: decisionOutcome, disabled: saving, onChange: setDecisionOutcome,
        }),
        error && ui.ErrorLine(error),
        h(ui.Actions, null,
          h(ui.Button, { variant: "prominent", type: "submit", loading: saving }, submitLabel),
          h(ui.Button, { variant: "outline", disabled: saving, onClick: close }, "Cancel"))));
  }

  function CustomerItemInspector({
    item, bridge, identity, businesses, showBusiness, canWrite, target, step, onBack, onClose, onMutated,
  }) {
    const [editing, setEditing] = useState(false);
    const [confirmArchive, setConfirmArchive] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const inFlight = React.useRef(false);

    useEffect(() => { setConfirmArchive(false); setError(""); }, [item.id]);

    const itemBusiness = businesses?.find((b) => b.id === item.businessId) ?? null;
    const rosterState = useCommunityRoster({ target, targetBusiness: itemBusiness, businesses });
    const humanOwner = resolveAssignee(item, rosterState, target?.viewer);
    const agentAssignee = resolveAgentAssignee(item, rosterState, itemBusiness?.host);
    const ownerSelect = buildAssigneeOptions(rosterState.humans, item.ownerPubkey, item.ownerName, { emptyLabel: "No human owner", fallbackPrefix: "Buzz user" });
    const agentSelect = buildAssigneeOptions(
      rosterState.agents,
      agentAssignee?.pubkey ?? "",
      agentAssignee?.name ?? "",
      { emptyLabel: "No agent", fallbackPrefix: "Agent", dropMissing: !agentAssignee },
    );

    async function patch(fields) {
      if (inFlight.current || !canWrite) return;
      inFlight.current = true;
      setBusy(true);
      setError("");
      try {
        const res = await bridge.call(identity, "save_roadmap_item", {
          businessId: item.businessId,
          id: item.id,
          ...fields,
        });
        await onMutated(res?.item ?? null, !!fields.archived);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    }

    const buzzSource = parseBuzzMessageUrl(item.sourceUrl);
    const waitText = item.stage !== "done" ? waitingLabel(item.waitingOn, item.businessName) : "";

    const header = h(ui.PanelHeader, {
      title: columnName(item.stage),
      lead: [
        h(ui.TonePill, { key: "stage", tone: columnTone(item.stage), dot: true }, columnName(item.stage)),
        step ? h(ui.IconButton, { key: "prev", label: "Previous ticket", glyph: "up", disabled: !step.previous, onClick: step.previous }) : null,
        step ? h(ui.IconButton, { key: "next", label: "Next ticket", glyph: "down", disabled: !step.next, onClick: step.next }) : null,
      ].filter(Boolean),
      navigation: onBack ? h(ui.IconButton, { label: "Back to roadmap", glyph: "back", large: true, onClick: onBack }) : null,
      actions: [
        canWrite ? h(ui.Button, { key: "edit", size: "sm", variant: "subtle", disabled: busy, onClick: () => setEditing(true) }, "Edit") : null,
        onClose ? h(ui.IconButton, { key: "close", label: "Close ticket", glyph: "x", onClick: onClose }) : null,
      ].filter(Boolean),
    });

    const footer = canWrite
      ? h(ui.DecisionBar, {
          status: error
            ? ui.Line(error, { role: "alert", danger: true })
            : busy
              ? ui.Status("Saving")
              : ui.Caption("J/K navigate · 1–4 move · C new"),
        },
        confirmArchive
          ? [
              h(ui.Button, { key: "yes", size: "sm", variant: "prominent", loading: busy, onClick: () => void patch({ archived: true }) }, "Confirm archive"),
              h(ui.Button, { key: "no", size: "sm", variant: "outline", disabled: busy, onClick: () => setConfirmArchive(false) }, "Cancel"),
            ]
          : h(ui.Button, { size: "sm", variant: "outline", disabled: busy, onClick: () => setConfirmArchive(true) }, "Archive"))
      : null;

    const chips = [
      showBusiness && h(ui.TonePill, { key: "biz", tone: "neutral" }, item.businessName),
      h(ui.TonePill, { key: "kind", tone: itemKindTone(item.kind) }, itemKindLabel(item.kind)),
      waitText && h(ui.TonePill, { key: "wait", tone: waitingTone(item.waitingOn), dot: true }, waitText),
      item.workstream && h(ui.TonePill, { key: "ws", tone: "neutral" }, item.workstream),
      item.visibility === "internal" && h(ui.TonePill, { key: "vis", tone: "violet" }, "Black 4 internal"),
      item.completedAt && h(ui.TonePill, { key: "done", tone: "teal" }, `Done ${formatShortDate(item.completedAt)}`),
    ].filter(Boolean);

    const body = h(ui.PanelBody, null,
      h(ui.Stack, { gap: 4 },
        ui.Title(item.title),
        canWrite && h(ui.Tabs, {
          variant: "segmented", label: "Stage", value: item.stage,
          items: COLUMNS.map(({ id, label, tone }) => ({ value: id, label, tone })),
          onChange: (next) => {
            if (next === item.stage) return;
            void patch({ stage: next, ...(next === "done" ? { waitingOn: "none" } : {}) });
          },
        }),
        chips.length > 0 && h(ui.ChipRow, null, ...chips),
        canWrite
          ? h(ui.Actions, null,
              item.stage !== "done" && h(ui.Pill, {
                label: "Waiting on", value: item.waitingOn,
                options: [
                  { id: "black4", label: "Waiting on Black 4" },
                  { id: "customer", label: `Waiting on ${item.businessName}` },
                  { id: "none", label: "Not waiting" },
                ],
                disabled: busy,
                onChange: (next) => { if (next !== item.waitingOn) void patch({ waitingOn: next }); },
              }),
              humanOwner && h(ui.Avatar, {
                name: humanOwner.name, picture: humanOwner.picture, size: "tiny", shape: "circle",
                label: `Human owner: ${humanOwner.name}`,
              }),
              h(ui.Pill, {
                label: "Human owner",
                value: ownerSelect.value,
                options: ownerSelect.options,
                disabled: busy,
                placeholder: "No human owner",
                onChange: (nextId) => {
                  if (nextId === ownerSelect.value) return;
                  const resolved = ownerSelect.resolve(nextId);
                  void patch({ ownerPubkey: resolved.pubkey, ownerName: resolved.name });
                },
              }),
              agentAssignee && h(ui.Avatar, {
                name: agentAssignee.name, picture: agentAssignee.picture, size: "tiny", shape: "squircle",
                label: `Assigned agent: ${agentAssignee.name}`,
              }),
              h(ui.Pill, {
                label: "Agent",
                value: agentSelect.value,
                options: agentSelect.options,
                disabled: busy,
                placeholder: "No agent",
                onChange: (nextId) => {
                  if (nextId === agentSelect.value) return;
                  const resolved = agentSelect.resolve(nextId);
                  void patch({ agentPubkey: resolved.pubkey, agentName: resolved.name });
                },
              }))
          : (humanOwner || agentAssignee) && h(ui.Actions, null,
              humanOwner && h(ui.AvatarCell, {
                avatar: h(ui.Avatar, { name: humanOwner.name, picture: humanOwner.picture, size: "tiny", shape: "circle" }),
              }, ui.Caption(`Owner: ${humanOwner.isViewer ? `${humanOwner.name} (You)` : humanOwner.name}`)),
              agentAssignee && h(ui.AvatarCell, {
                avatar: h(ui.Avatar, { name: agentAssignee.name, picture: agentAssignee.picture, size: "tiny", shape: "squircle" }),
              }, ui.Caption(`Agent: ${agentAssignee.name}`))),
        h(ui.ContextBox, { label: "Details" },
          item.details
            ? h(CardMarkdown, { content: item.details, session: target?.session })
            : ui.Note(canWrite ? "No details yet. Select Edit to add context or next steps." : "No additional details.")),
        item.decisionOutcome && h(ui.ContextBox, { label: "Decision outcome" },
          h(CardMarkdown, { content: item.decisionOutcome, session: target?.session })),
        buzzSource && target && h(ui.ContextBox, { label: "Source conversation", inset: false, padded: false },
          h(ui.Group, null,
            h(ui.Row, {
              title: channelLabel(target.session, buzzSource.channel) || "Source thread",
              description: "Original Buzz conversation",
              trailing: h(ui.Button, {
                size: "sm", variant: "subtle",
                onClick: () => { void target.open(buzzSource).catch((reason) => setError(errorText(reason))); },
              }, "Open thread →"),
            }))),
        ui.Caption([
          item.createdByAgent ? `Added by ${item.createdByAgent} (${item.createdBy})` : `Added by ${item.createdBy}`,
          item.updatedAt ? `Updated ${formatShortDate(item.updatedAt)}` : "",
        ].filter(Boolean).join(" · "))));

    return h(React.Fragment, null,
      h(ui.Subview, { header, footer }, body),
      editing && h(CustomerItemForm, {
        title: "Edit roadmap ticket",
        bridge, identity, businesses, target,
        defaultBusinessId: item.businessId,
        initial: item,
        submitLabel: "Save changes",
        close: () => setEditing(false),
        async onSaved(saved) { setEditing(false); await onMutated(saved, false); },
      }));
  }

  function CustomerRoadmapBoard({
    bridge, identity, target, panel = false, isBlack4Community, activeBusiness, businesses, navTabs, tab, onTab,
  }) {
    const isStaff = !!identity?.staff;
    const isPortfolio = isStaff && isBlack4Community;
    const canWrite = canWriteCustomerRoadmap(bridge);
    const [businessFilter, setBusinessFilter] = useState("all");
    const [quickFilter, setQuickFilter] = useState("all");
    const [layout, setLayout] = useState("board");
    const [columnFilter, setColumnFilter] = useState("all");
    const [query, setQuery] = useState("");
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [selected, setSelected] = useState(null);
    const [addingStage, setAddingStage] = useState(null);
    const [dragId, setDragId] = useState(null);
    const [dropCol, setDropCol] = useState(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const searchRef = React.useRef(null);
    const sequence = React.useRef(0);

    const scopedBusinessId = isPortfolio
      ? (businessFilter === "all" ? undefined : businessFilter)
      : activeBusiness?.id;
    const scopedBusiness = scopedBusinessId
      ? (businesses.find((b) => b.id === scopedBusinessId) ?? activeBusiness)
      : null;
    const rosterState = useCommunityRoster({ target, targetBusiness: scopedBusiness, businesses });
    const hostByBusinessId = new Map((businesses ?? []).map((b) => [b.id, b.host]));
    const agentFor = (item) => resolveAgentAssignee(item, rosterState, hostByBusinessId.get(item.businessId) || scopedBusiness?.host || "");
    const viewerKey = typeof target?.viewer === "string" && HEX.test(target.viewer.toLowerCase())
      ? target.viewer.toLowerCase()
      : null;

    const buildArgs = React.useCallback((offset = 0) => ({
      ...(scopedBusinessId ? { businessId: scopedBusinessId } : {}),
      ...(quickFilter === "mine" && viewerKey ? { ownerPubkey: viewerKey } : {}),
      ...(quickFilter === "waiting_black4" ? { waitingOn: "black4" } : {}),
      ...(quickFilter === "waiting_customer" ? { waitingOn: "customer" } : {}),
      ...(quickFilter === "decisions" ? { kind: "decision" } : {}),
      ...(quickFilter === "blockers" ? { kind: "blocker" } : {}),
      ...(quickFilter === "internal" && isStaff ? { visibility: "internal" } : {}),
      ...(query.trim() ? { query: query.trim() } : {}),
      limit: 150,
      offset,
    }), [scopedBusinessId, quickFilter, viewerKey, isStaff, query]);

    const refresh = React.useCallback(async () => {
      if (!identity || (!isPortfolio && !scopedBusinessId)) return;
      const attempt = ++sequence.current;
      try {
        const res = await bridge.call(identity, "list_roadmap_items", buildArgs(0));
        if (attempt === sequence.current) {
          setData(res);
          setError("");
        }
      } catch (reason) {
        if (attempt === sequence.current) setError(errorText(reason));
      }
    }, [bridge, identity, isPortfolio, scopedBusinessId, buildArgs]);

    useEffect(() => {
      const timer = setTimeout(() => { void refresh(); }, query ? 180 : 0);
      return () => { clearTimeout(timer); ++sequence.current; };
    }, [refresh, query]);

    useEffect(() => {
      if (!identity || (!isPortfolio && !scopedBusinessId)) return;
      const timer = setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState !== "hidden") void refresh();
      }, 20000);
      return () => clearInterval(timer);
    }, [identity, isPortfolio, scopedBusinessId, refresh]);

    const loadMore = async () => {
      if (!data?.hasMore || loadingMore || !identity) return;
      setLoadingMore(true);
      try {
        const next = await bridge.call(identity, "list_roadmap_items", buildArgs(data.items.length));
        setData((prev) => prev ? {
          ...next,
          items: [...prev.items, ...(next.items ?? []).filter((row) => !prev.items.some((e) => e.id === row.id))],
        } : next);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setLoadingMore(false);
      }
    };

    const items = data?.items ?? [];
    const counts = data?.counts;
    const ordered = COLUMNS.flatMap((col) => items.filter((item) => item.stage === col.id));
    const effectiveSelected = !panel && layout === "list"
      ? (selected && ordered.some((item) => item.id === selected) ? selected : ordered[0]?.id ?? null)
      : selected;
    const current = items.find((item) => item.id === effectiveSelected) ?? null;
    const step = stepFor(ordered, effectiveSelected, setSelected);

    const handleMove = React.useCallback(async (item, nextStage) => {
      if (!canWrite || !item || item.stage === nextStage) return;
      setData((prev) => prev ? {
        ...prev,
        items: prev.items.map((row) => row.id === item.id ? {
          ...row, stage: nextStage, ...(nextStage === "done" ? { waitingOn: "none" } : {}),
        } : row),
      } : prev);
      try {
        await bridge.call(identity, "save_roadmap_item", {
          businessId: item.businessId,
          id: item.id,
          stage: nextStage,
          ...(nextStage === "done" ? { waitingOn: "none" } : {}),
        });
        await refresh();
      } catch (reason) {
        setError(errorText(reason));
        await refresh();
      }
    }, [canWrite, bridge, identity, refresh]);

    useEffect(() => {
      if (panel) return;
      boardCommands = {
        modalOpen: !!addingStage,
        next: ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[Math.min(idx + 1, ordered.length - 1)].id);
        } : undefined,
        previous: ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[idx <= 0 ? 0 : idx - 1].id);
        } : undefined,
        focusSearch: () => searchRef.current?.focus?.(),
        newCard: canWrite ? () => setAddingStage("later") : undefined,
        moveSelected: canWrite && current ? (stage) => { void handleMove(current, stage); } : undefined,
        closeInspector: layout === "board" && selected ? () => setSelected(null) : undefined,
      };
      return () => { boardCommands = {}; };
    });

    const boardTitle = isPortfolio
      ? (scopedBusiness ? `${scopedBusiness.name} Roadmap` : "Customer Roadmaps")
      : (activeBusiness ? `${activeBusiness.name} Roadmap` : "Customer Roadmap");
    const customerFilterLabel = scopedBusiness ? `Waiting on ${scopedBusiness.name}` : "Waiting on customer";
    const activeCount = counts ? (counts.now + counts.next + counts.later) : items.filter((i) => i.stage !== "done").length;
    const waitB4Count = counts?.waitingOnBlack4 ?? 0;

    const filterItems = [
      { value: "all", label: "All" },
      ...(viewerKey ? [{ value: "mine", label: "Assigned to me" }] : []),
      { value: "waiting_black4", label: waitB4Count > 0 ? `Waiting on Black 4 · ${waitB4Count}` : "Waiting on Black 4" },
      { value: "waiting_customer", label: counts?.waitingOnCustomer ? `${customerFilterLabel} · ${counts.waitingOnCustomer}` : customerFilterLabel },
      { value: "decisions", label: counts?.decisions ? `Decisions · ${counts.decisions}` : "Decisions" },
      { value: "blockers", label: counts?.blockers ? `Blockers · ${counts.blockers}` : "Blockers" },
      ...(isStaff ? [{ value: "internal", label: "Internal" }] : []),
    ];

    const showBizPill = isPortfolio && !scopedBusinessId;
    const itemPills = (item) => {
      const pills = [];
      const humanOwner = resolveAssignee(item, rosterState, viewerKey);
      const agentAssignee = agentFor(item);
      if (showBizPill) pills.push(h(ui.TonePill, { key: "biz", tone: "neutral" }, item.businessName));
      if (item.kind !== "task") pills.push(h(ui.TonePill, { key: "kind", tone: itemKindTone(item.kind) }, itemKindLabel(item.kind)));
      if (item.stage !== "done" && item.waitingOn !== "none") {
        pills.push(h(ui.TonePill, { key: "wait", tone: waitingTone(item.waitingOn), dot: true }, waitingLabel(item.waitingOn, showBizPill ? "" : item.businessName)));
      }
      if (humanOwner) {
        pills.push(h(ui.TonePill, { key: "owner", tone: humanOwner.isViewer ? "cyan" : "neutral" }, humanOwner.name));
      }
      if (agentAssignee) {
        pills.push(h(ui.TonePill, { key: "agent", tone: "teal" }, agentAssignee.name));
      }
      if (item.workstream) pills.push(h(ui.TonePill, { key: "ws", tone: "neutral" }, item.workstream));
      if (item.visibility === "internal") pills.push(h(ui.TonePill, { key: "int", tone: "violet" }, "Internal"));
      return pills.length ? pills : undefined;
    };

    const detail = current ? (narrow) => h(CustomerItemInspector, {
      key: current.id,
      item: current,
      bridge, identity, businesses,
      showBusiness: isPortfolio,
      canWrite,
      target,
      step,
      onBack: narrow ? () => setSelected(null) : undefined,
      onClose: !narrow && layout === "board" ? () => setSelected(null) : undefined,
      async onMutated(saved, archived) {
        if (archived) setSelected(null);
        else if (saved?.id) setSelected(saved.id);
        await refresh();
      },
    }) : null;

    if (panel) {
      if (current) {
        return h(ui.Surface, { label: boardTitle }, detail(true));
      }
      const panelHeader = h(ui.PanelHeader, {
        title: boardTitle,
        actions: [
          h(ui.Button, { key: "full", size: "sm", variant: "outline", onClick: openBoard }, "Full board"),
          h(ui.IconButton, { key: "refresh", label: "Refresh roadmap", glyph: "refresh", onClick: refresh }),
          canWrite && h(ui.IconButton, { key: "add", label: "New roadmap ticket", glyph: "plus", onClick: () => setAddingStage("later") }),
        ].filter(Boolean),
      });
      const panelToolbar = h(ui.Toolbar, null,
        h(ui.SearchField, { label: "Search roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery, width: "100%" }),
        h(ui.Tabs, {
          label: "Filter by stage", value: columnFilter,
          items: [{ value: "all", label: "All" }, ...COLUMNS.map((c) => ({ value: c.id, label: c.label, tone: c.tone }))],
          onChange: setColumnFilter,
        }));
      const visibleCols = columnFilter === "all" ? COLUMNS : COLUMNS.filter((c) => c.id === columnFilter);
      const groups = visibleCols.map((col) => ({ ...col, rows: items.filter((item) => item.stage === col.id) })).filter((g) => g.rows.length > 0);
      const panelBody = error && !data
        ? h(ui.Failure, { message: error, retry: refresh })
        : !data
          ? h(ui.Skeleton, { layout: "list" })
          : groups.length
            ? h(ui.Stack, { gap: 4 }, ...groups.map((group) =>
                h(ui.ListGroup, { key: group.id, label: group.label, count: group.rows.length },
                  ...group.rows.map((item) => {
                    const humanOwner = resolveAssignee(item, rosterState, viewerKey);
                    const agentAssignee = agentFor(item);
                    return h(ui.SelectRow, {
                      key: item.id,
                      title: item.title,
                      subtitle: previewText(item.details),
                      avatar: humanOwner
                        ? h(ui.Avatar, { name: humanOwner.name, picture: humanOwner.picture, size: "tiny", shape: "circle" })
                        : agentAssignee
                          ? h(ui.Avatar, { name: agentAssignee.name, picture: agentAssignee.picture, size: "tiny", shape: "squircle" })
                          : undefined,
                      meta: [
                        showBizPill ? item.businessName : "",
                        item.kind !== "task" ? itemKindLabel(item.kind) : "",
                        item.stage !== "done" ? waitingLabel(item.waitingOn, "") : "",
                        humanOwner ? humanOwner.name : "",
                        agentAssignee ? agentAssignee.name : "",
                      ].filter(Boolean).join(" · ") || undefined,
                      onOpen: () => setSelected(item.id),
                    });
                  }))))
            : h(ui.EmptyState, { glyph: "route", title: query ? "No matching tickets" : "No roadmap tickets yet", frame: "none" });
      return h(ui.Surface, { label: boardTitle },
        h(ui.Subview, { header: panelHeader }, panelToolbar, h(ui.PanelBody, null, panelBody)),
        addingStage && canWrite && h(CustomerItemForm, {
          title: "New roadmap ticket", bridge, identity, businesses, target,
          defaultBusinessId: scopedBusinessId,
          initial: { stage: addingStage },
          close: () => setAddingStage(null),
          async onSaved(saved) { setAddingStage(null); if (saved?.id) setSelected(saved.id); await refresh(); },
        }));
    }

    const header = h(ui.PanelHeader, {
      title: boardTitle, glyph: "route", transparent: true,
      meta: data ? h(ui.TonePill, { tone: waitB4Count > 0 ? "amber" : "teal", dot: true },
        waitB4Count > 0 ? `${activeCount} active · ${waitB4Count} waiting on Black 4` : `${activeCount} active · ${counts?.done ?? 0} done`) : null,
      actions: [
        h(ui.Tabs, {
          key: "layout", variant: "segmented", label: "View layout", value: layout,
          items: [{ value: "board", label: "Board" }, { value: "list", label: "List" }],
          onChange: setLayout,
        }),
        h(ui.IconButton, { key: "refresh", label: "Refresh roadmap", glyph: "refresh", onClick: refresh }),
        canWrite && h(ui.Button, { key: "add", size: "sm", variant: "prominent", onClick: () => setAddingStage("later") }, "+ New ticket"),
      ].filter(Boolean),
    });

    const toolbar = h(ui.Toolbar, {
      flush: true, transparent: true,
      trailing: [
        isPortfolio && businesses.length > 0 && h(ui.Pill, {
          key: "biz", label: "Customer", value: businessFilter,
          options: [{ id: "all", label: "All customers" }, ...businesses.map((b) => ({ id: b.id, label: b.name }))],
          onChange: (next) => { setBusinessFilter(next); setSelected(null); },
        }),
        h(ui.FilterPills, {
          key: "filter", label: "Quick filter", value: quickFilter,
          items: filterItems, onChange: setQuickFilter,
        }),
        h(ui.SearchField, {
          key: "search", inputRef: searchRef, label: "Search roadmap", placeholder: "Search tickets…",
          value: query, onChange: setQuery, shortcut: "/",
        }),
      ].filter(Boolean),
    }, navTabs ? h(ui.Tabs, { label: "Roadmap view", value: tab, items: navTabs, onChange: onTab }) : null);

    let body;
    if (!identity) {
      body = h(ui.PanelBody, null, h(ui.EmptyState, {
        glyph: "route", title: "Sign in to Black 4",
        description: "Sign in to view and manage this roadmap.",
        frame: "none", action: h(bridge.SignInPrompt),
      }));
    } else if (!isPortfolio && !scopedBusinessId) {
      body = h(ui.PanelBody, null, h(ui.EmptyState, {
        glyph: "route", title: "Community not linked to a business",
        description: "Link this Buzz community to a business in Black 4 to use its customer roadmap.",
        frame: "none",
      }));
    } else if (error && !data) {
      body = h(ui.PanelBody, null, h(ui.Failure, { message: error, retry: refresh }));
    } else if (!data) {
      body = h(ui.Skeleton, { layout: layout === "board" ? "board" : "list" });
    } else if (layout === "list") {
      const visible = columnFilter === "all" ? items : items.filter((item) => item.stage === columnFilter);
      const stageCounts = Object.fromEntries(COLUMNS.map(({ id }) => [id, items.filter((i) => i.stage === id).length]));
      const tableCols = [
        ...(showBizPill ? [{
          key: "business", label: "Customer", width: "9.5rem",
          render: (item) => ui.Strong(item.businessName),
        }] : []),
        {
          key: "title", label: "Ticket", wrap: true,
          render: (item) => {
            const summary = previewText(item.details);
            const clipped = summary.length > 100 ? `${summary.slice(0, 98).trimEnd()}…` : summary;
            return ui.Lines(ui.Strong(item.title), clipped ? ui.Caption(clipped) : null);
          },
        },
        {
          key: "stage", label: "Stage", width: "6rem",
          render: (item) => h(ui.TonePill, { tone: columnTone(item.stage), dot: true }, columnName(item.stage)),
        },
        {
          key: "kind", label: "Type", width: "6.5rem",
          render: (item) => h(ui.TonePill, { tone: itemKindTone(item.kind) }, itemKindLabel(item.kind)),
        },
        {
          key: "waiting", label: "Waiting on", width: "9.5rem",
          render: (item) => item.stage !== "done" && item.waitingOn !== "none"
            ? h(ui.TonePill, { tone: waitingTone(item.waitingOn), dot: true }, item.waitingOn === "black4" ? "Black 4" : item.businessName)
            : ui.Caption("—"),
        },
        {
          key: "owner", label: "Owner & agent", width: "11rem",
          render: (item) => {
            const humanOwner = resolveAssignee(item, rosterState, viewerKey);
            const agentAssignee = agentFor(item);
            if (!humanOwner && !agentAssignee) return ui.Caption("—");
            return ui.Lines(
              humanOwner
                ? h(ui.AvatarCell, {
                    avatar: h(ui.Avatar, { name: humanOwner.name, picture: humanOwner.picture, size: "tiny", shape: "circle" }),
                  }, ui.Caption(humanOwner.isViewer ? `${humanOwner.name} (You)` : humanOwner.name))
                : null,
              agentAssignee
                ? h(ui.AvatarCell, {
                    avatar: h(ui.Avatar, { name: agentAssignee.name, picture: agentAssignee.picture, size: "tiny", shape: "squircle" }),
                  }, ui.Caption(agentAssignee.name))
                : null,
            );
          },
        },
      ];
      const listContent = h(ui.Stack, { gap: 4 },
        h(ui.Tabs, {
          label: "Filter by stage", value: columnFilter,
          items: [
            { value: "all", label: `All · ${items.length}` },
            ...COLUMNS.map((col) => ({ value: col.id, label: `${col.label} · ${stageCounts[col.id]}`, tone: col.tone })),
          ],
          onChange: setColumnFilter,
        }),
        visible.length
          ? h(ui.ContextBox, { inset: false, padded: false },
              h(ui.DataTable, {
                label: boardTitle, columns: tableCols, rows: visible, selectedId: effectiveSelected,
                onSelect: (item) => setSelected(item.id),
                onActivate: (item) => setSelected(item.id),
              }))
          : h(ui.EmptyState, {
              glyph: "route",
              title: query || quickFilter !== "all" ? "No matching tickets" : "No tickets yet",
              description: query || quickFilter !== "all"
                ? "Try clearing your search or filter."
                : "Ask an agent to add something to the roadmap or click + New ticket.",
              frame: "none",
            }),
        data.hasMore && h(ui.Actions, null,
          h(ui.Button, { size: "sm", variant: "outline", loading: loadingMore, onClick: loadMore }, `Load more (${items.length} of ${data.total})`)));
      body = h(ui.BoardWorkspace, { label: boardTitle, board: listContent, detail, showing: !!detail });
    } else {
      const board = (query || quickFilter !== "all") && !items.length
        ? h(ui.EmptyState, {
            glyph: "route", title: "No matching tickets",
            description: "Try another keyword or switch filters.",
            frame: "none",
          })
        : h(ui.Stack, { gap: 4 },
            h(ui.BoardColumns, { label: boardTitle }, COLUMNS.map((column) => {
              const colItems = items.filter((item) => item.stage === column.id);
              return h(ui.BoardColumn, {
                key: column.id,
                label: column.label,
                tone: column.tone,
                glyph: column.glyph,
                count: colItems.length,
                dropActive: canWrite && dropCol === column.id,
                onDragOver: canWrite ? (event) => { event.preventDefault(); if (dropCol !== column.id) setDropCol(column.id); } : undefined,
                onDragLeave: canWrite ? (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDropCol((prev) => prev === column.id ? null : prev); } : undefined,
                onDrop: canWrite ? (event) => {
                  event.preventDefault();
                  const movedId = dragId || event.dataTransfer?.getData?.("text/plain");
                  setDragId(null);
                  setDropCol(null);
                  const moved = items.find((i) => i.id === movedId);
                  if (moved) void handleMove(moved, column.id);
                } : undefined,
                action: canWrite
                  ? h(ui.IconButton, { label: `Add ticket to ${column.label}`, glyph: "plus", onClick: () => setAddingStage(column.id) })
                  : null,
              }, colItems.map((item) => {
                const menuItems = canWrite ? [
                  ...COLUMNS.filter((c) => c.id !== item.stage).map((c) => ({
                    label: `Move to ${c.label}`,
                    onSelect: () => handleMove(item, c.id),
                  })),
                ] : [];
                return h(ui.BoardCard, {
                  key: item.id,
                  title: item.title,
                  summary: previewText(item.details) || (item.decisionOutcome ? `Decision: ${previewText(item.decisionOutcome)}` : ""),
                  meta: itemPills(item),
                  trailing: canWrite ? h(ui.Menu, { label: `Actions for ${item.title}`, variant: "ghost", items: menuItems }) : null,
                  selected: effectiveSelected === item.id,
                  draggable: canWrite,
                  onDragStart: canWrite ? (event) => {
                    setDragId(item.id);
                    try { event.dataTransfer?.setData?.("text/plain", item.id); } catch {}
                  } : undefined,
                  onDragEnd: canWrite ? () => { setDragId(null); setDropCol(null); } : undefined,
                  onOpen: () => setSelected(item.id),
                });
              }));
            })),
            data.hasMore && h(ui.Actions, null,
              h(ui.Button, { size: "sm", variant: "outline", loading: loadingMore, onClick: loadMore }, `Load more (${items.length} of ${data.total})`)));
      body = h(ui.BoardWorkspace, { label: boardTitle, board, detail, showing: !!detail });
    }

    return h(ui.Page, {
      label: boardTitle, fill: true, aurora: true, header,
      onFocus: () => { boardFocused = true; },
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) boardFocused = false; },
    },
      toolbar,
      error && data && ui.ErrorLine(error),
      body,
      addingStage && canWrite && h(CustomerItemForm, {
        title: "New roadmap ticket",
        bridge, identity, businesses, target,
        defaultBusinessId: scopedBusinessId,
        initial: { stage: addingStage },
        close: () => setAddingStage(null),
        async onSaved(saved) { setAddingStage(null); if (saved?.id) setSelected(saved.id); await refresh(); },
      }));
  }

  function ProductBoard({ bridge, identity, navTabs, tab, onTab }) {
    const engagement = hasEngagement(bridge);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [layout, setLayout] = useState("board");
    const [query, setQuery] = useState("");
    const [columnFilter, setColumnFilter] = useState("all");
    const [selected, setSelected] = useState(null);
    const [reporting, setReporting] = useState(null);
    const [votingId, setVotingId] = useState(null);
    const searchRef = React.useRef(null);
    const sequence = React.useRef(0);
    const refresh = React.useCallback(async () => {
      if (!identity) return;
      const attempt = ++sequence.current;
      try {
        const board = await loadProductBoard(bridge, identity, { force: true });
        if (attempt === sequence.current) {
          setData(board);
          setError("");
          const followed = (board?.cards ?? []).filter((card) => card.upvoted);
          notifyShippedItems(identity.generation, followed);
        }
      } catch (reason) {
        if (attempt === sequence.current) setError(errorText(reason));
      }
    }, [bridge, identity]);
    useEffect(() => { void refresh(); return () => { ++sequence.current; }; }, [refresh]);

    const cards = data?.cards ?? [];
    const showingMyReports = tab === "my-reports" || layout === "my-reports";
    const matched = searchCards(cards, query, layout === "list" && columnFilter !== "all" ? columnFilter : undefined);
    const ordered = layout === "shipped"
      ? [...matched].filter((card) => card.column === "done").sort((a, b) => (b.shippedAt ?? "").localeCompare(a.shippedAt ?? ""))
      : COLUMNS.flatMap((col) => matched.filter((card) => card.column === col.id));
    const effectiveSelected = (layout === "list" || layout === "shipped")
      ? (selected && ordered.some((card) => card.id === selected) ? selected : ordered[0]?.id ?? null)
      : selected;
    const current = cards.find((card) => card.id === effectiveSelected);
    const step = stepFor(ordered, effectiveSelected, setSelected);

    async function toggleVote(card) {
      if (!engagement || !identity || votingId) return;
      const nextVoted = !card.upvoted;
      const optimisticUpvotes = Math.max(0, (card.upvotes ?? 0) + (nextVoted ? 1 : -1));
      setVotingId(card.id);
      setData((prev) => prev ? {
        ...prev,
        cards: prev.cards.map((item) => item.id === card.id ? { ...item, upvoted: nextVoted, upvotes: optimisticUpvotes } : item),
      } : prev);
      try {
        const res = await bridge.call(identity, "vote_product_roadmap_card", { cardId: card.id, voted: nextVoted });
        patchCachedVote(identity.generation, card.id, res.voted, res.upvotes);
        setData((prev) => prev ? {
          ...prev,
          cards: prev.cards.map((item) => item.id === card.id ? { ...item, upvoted: res.voted, upvotes: res.upvotes } : item),
        } : prev);
      } catch (reason) {
        setError(errorText(reason));
        await refresh();
      } finally {
        setVotingId(null);
      }
    }

    useEffect(() => {
      boardCommands = {
        modalOpen: !!reporting,
        next: !showingMyReports && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[Math.min(idx + 1, ordered.length - 1)].id);
        } : undefined,
        previous: !showingMyReports && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[idx <= 0 ? 0 : idx - 1].id);
        } : undefined,
        focusSearch: !showingMyReports ? () => searchRef.current?.focus?.() : undefined,
        closeInspector: layout === "board" && selected ? () => setSelected(null) : undefined,
      };
      return () => { boardCommands = {}; };
    });

    const layoutItems = [
      { value: "board", label: "Board" },
      { value: "list", label: "List" },
      { value: "shipped", label: "Shipped" },
      ...(engagement && identity ? [{ value: "my-reports", label: "My reports" }] : []),
    ];

    const header = h(ui.PanelHeader, {
      title: "Black 4 Public Roadmap", glyph: "route", transparent: true,
      meta: data?.publication
        ? h(ui.TonePill, { tone: "teal", dot: true }, `${cards.length} ${cards.length === 1 ? "item" : "items"}`)
        : null,
      actions: [
        identity && (data?.publication || showingMyReports) && h(ui.Tabs, {
          key: "layout", variant: "segmented", label: "View layout", value: showingMyReports ? "my-reports" : layout,
          items: layoutItems, onChange: (next) => {
            if (tab === "my-reports" && next !== "my-reports") onTab("product");
            setLayout(next);
          },
        }),
        identity && h(ui.IconButton, { key: "refresh", label: "Refresh Black 4 Roadmap", glyph: "refresh", onClick: refresh }),
        identity && h(ui.Button, { key: "feedback", size: "sm", variant: "prominent", onClick: () => setReporting({ title: "", details: "" }) }, "Send to Black 4"),
      ].filter(Boolean),
    });

    const toolbar = (navTabs || (identity && data?.publication && !showingMyReports))
      ? h(ui.Toolbar, {
          flush: true, transparent: true,
          trailing: identity && data?.publication && !showingMyReports ? [
            query && ui.Caption(`${matched.length} of ${cards.length}`),
            h(ui.SearchField, { key: "search", inputRef: searchRef, label: "Search Black 4 Roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery, shortcut: "/" }),
          ].filter(Boolean) : undefined,
        },
        navTabs ? h(ui.Tabs, { label: "Roadmap view", value: tab, items: navTabs, onChange: onTab }) : null)
      : null;

    const cardDetail = current ? (narrow) => h(CardInspector, {
      key: current.id,
      card: current,
      canWrite: false,
      step,
      onVote: engagement ? toggleVote : undefined,
      voting: votingId === current.id,
      onBack: narrow ? () => setSelected(null) : undefined,
      onClose: !narrow && layout === "board" ? () => setSelected(null) : undefined,
      onFeedback: (item) => setReporting({ title: cleanTitle(`Feedback: ${item.title}`), details: "", card: item }),
    }) : null;

    let body;
    if (!identity) body = h(ui.PanelBody, null, h(ui.EmptyState, {
      glyph: "route", title: "Black 4 Roadmap",
      description: "The product board is available through your Black 4 account.",
      frame: "none", action: h(bridge.SignInPrompt),
    }));
    else if (showingMyReports) body = h(MyReportsWorkspace, {
      bridge, identity,
      onNewFeedback: () => setReporting({ title: "", details: "" }),
      onOpenCard: (cardId) => {
        setSelected(cardId);
        if (tab === "my-reports") onTab("product");
        if (layout === "my-reports") setLayout("board");
      },
    });
    else if (error && !data) body = h(ui.PanelBody, null, h(ui.Failure, { message: error, retry: refresh }));
    else if (!data) body = h(ui.Skeleton, { layout: layout === "board" ? "board" : "list" });
    else if (!data.publication) body = h(ui.PanelBody, null, h(ui.EmptyState, {
      glyph: "route", title: "Black 4 has yet to publish the roadmap", frame: "none",
    }));
    else if (layout === "shipped") body = h(ShippedWorkspace, {
      cards: matched, selected: effectiveSelected, onSelect: setSelected, detail: cardDetail,
    });
    else body = h(CardsWorkspace, {
      label: "Black 4 Roadmap",
      cards,
      canWrite: false,
      layout,
      query,
      columnFilter,
      onColumnFilter: setColumnFilter,
      selected: effectiveSelected,
      onSelect: setSelected,
      onVote: engagement ? toggleVote : undefined,
      votingId,
      detail: cardDetail,
    });

    return h(ui.Page, {
      label: "Black 4 Roadmap", fill: true, aurora: true, header,
      onFocus: () => { boardFocused = true; },
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) boardFocused = false; },
    },
      toolbar,
      body,
      identity && reporting && h(FeedbackForm, { bridge, identity, initial: reporting, close: () => setReporting(null) }));
  }

  function PublishBoard({ bridge, identity, target, close, onPublished }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [receipt, setReceipt] = useState(null);
    const publishing = React.useRef(false);
    async function publish() {
      if (publishing.current) return;
      publishing.current = true;
      setBusy(true);
      setError("");
      try {
        if (!staffBoard(target, identity)) throw new Error("Open the Black 4 roadmap again.");
        let board = await target.store.readBoard();
        if (!board.head) {
          await target.store.initialize();
          board = await target.store.readBoard();
        }
        if (!staffBoard(target, identity) || !board.head) throw new Error("Refresh the Black 4 roadmap and try again.");
        const { head, cards } = board;
        const result = await bridge.call(identity, "publish_product_roadmap", {
          revision: head.id, createdAt: head.created_at,
          cards: cards.map(({ id, title, details, column }) => ({ id, title, details, column })),
        });
        setReceipt(result);
        onPublished?.(result);
      } catch (reason) { setError(errorText(reason)); }
      finally { publishing.current = false; setBusy(false); }
    }
    return h(Dialog, { title: "Publish the Black 4 roadmap", close: () => { if (!publishing.current) close(); } },
      h(ui.Stack, null, receipt ? h("p", { role: "status" }, "The whole board is visible to signed-in Black 4 customers.")
        : ui.Note("Customers will see every card’s title, context, and column. Publish again after making changes."),
        error && ui.ErrorLine(error),
        h(ui.Actions, null, !receipt && h(ui.Button, { loading: busy, variant: "prominent", onClick: publish }, "Publish to customers"),
          h(ui.Button, { disabled: busy, onClick: close }, receipt ? "Done" : "Cancel"))));
  }

  function CardForm({ title: heading, initial, save, onDone, close, note, submitLabel = "Save" }) {
    const [title, setTitle] = useState(initial.title);
    const [details, setDetails] = useState(initial.details);
    const [column, setColumn] = useState(initial.column ?? "later");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const inFlight = React.useRef(false);
    async function submit(event) {
      event.preventDefault();
      if (inFlight.current) return;
      if (!cleanTitle(title)) { setError("Enter a title."); return; }
      inFlight.current = true;
      setSaving(true);
      setError("");
      try { await onDone(await save({ title, details, column })); }
      catch (reason) { setError(errorText(reason)); }
      finally { inFlight.current = false; setSaving(false); }
    }
    return h(Dialog, { title: heading, close: () => { if (!inFlight.current) close(); } },
      h(ui.Stack, { as: "form", gap: 4, onSubmit: submit },
        note && ui.Line(note),
        h(ui.Input, {
          "aria-label": "Title", placeholder: "Title", value: title, maxLength: 160, autoFocus: true,
          onChange: (event) => setTitle(event.target.value),
        }),
        h(ui.TextField, { label: "Context", optional: true, rows: 4, maxLength: 1600, value: details, onChange: setDetails }),
        h(ui.Tabs, {
          variant: "segmented", label: "Roadmap column", value: column,
          items: COLUMNS.map(({ id, label, tone }) => ({ value: id, label, tone })),
          onChange: setColumn,
        }),
        error && ui.Line(error, { role: "alert", danger: true }),
        h(ui.Actions, null, h(ui.Button, { variant: "prominent", type: "submit", loading: saving }, submitLabel),
          h(ui.Button, { disabled: saving, onClick: close }, "Cancel"))));
  }

  function CaptureForm({ message, session, close, command }) {
    const target = runtime;
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const bizCache = useSyncExternalStore(subscribeBusinesses, readBusinessCache, readBusinessCache);
    useEffect(() => {
      if (bridge && identity && hasCustomerRoadmap(bridge)) void loadBusinesses(bridge, identity);
    }, [bridge, identity]);

    if (!target || session !== target.session) return h(Dialog, { title: "Save to roadmap", close }, ui.Line("Connect to this Buzz community to save."));
    const isBlack4 = originKey(target.origin) === BLACK4_ORIGIN;
    const activeBiz = !isBlack4 && identity && bizCache.generation === identity.generation
      ? businessForOrigin(bizCache, target.origin)
      : null;

    if (activeBiz && bridge && identity && canWriteCustomerRoadmap(bridge)) {
      const ch = session.channels.get?.(message.channelId);
      const isPublic = !!ch && ch.visibility === "public" && !ch.private && !ch.hidden && !ch.huddle;
      const sourceUrl = isPublic ? messageLink({ channel: message.channelId, id: message.id, root: message.threadRootId }) : undefined;
      const parsed = !command && isPublic ? fromText(message.content) : { title: "", details: "" };
      return h(CustomerItemForm, {
        title: `Save to ${activeBiz.name} Roadmap`,
        bridge, identity, target,
        businesses: bizCache.list,
        defaultBusinessId: activeBiz.id,
        initial: { title: parsed.title, details: parsed.details, stage: "later", kind: "request", waitingOn: "black4", sourceUrl },
        note: isPublic
          ? `Saves directly to ${activeBiz.name}'s roadmap with a link to this message.`
          : `Enter what to track on ${activeBiz.name}'s roadmap. Private chat text stays here.`,
        submitLabel: "Save to roadmap",
        close,
        onSaved() {
          close();
          if (!command) void openBoard();
        },
      });
    }

    let roadmap;
    try {
      roadmap = target.store.getChannel();
    } catch (error) {
      return h(Dialog, { title: "Save to roadmap", close }, ui.Line(errorText(error), { role: "alert", danger: true }));
    }
    const shareable = sourceCanBeShared(session, message.channelId, roadmap);
    const source = shareable ? { channel: message.channelId, id: message.id, root: message.threadRootId } : undefined;
    const initial = !command && shareable ? fromText(message.content) : { title: "", details: "" };
    return h(CardForm, {
      title: "Save to roadmap", initial, close,
      note: shareable ? `Saves to #${roadmap.name.replace(/^#/, "")} with a link to this message.`
        : "Enter what you want to share in #roadmap. The private conversation stays here.",
      async save(fields) {
        if (target.store.getChannel().id !== roadmap.id) throw new Error("The roadmap channel changed. Open this form again.");
        return target.store.add({ ...fields, source, command: (command || !shareable) ? message.id : undefined, privateSource: !shareable }, undefined,
          source ? () => {
            if (!sourceCanBeShared(session, message.channelId, roadmap)) throw new Error("Access to the source changed. Open this form again.");
          } : undefined);
      },
      onDone(card) {
        if (!shareable && card.id === message.id) target.origins.save(card.id, {
          channel: message.channelId, id: message.id, root: message.threadRootId,
        });
        if (command) target.emit(message.id, { card });
        close();
        if (!command) void openBoard();
      },
    });
  }

  function CommandReceipt({ session, message }) {
    const target = runtime;
    const [editing, setEditing] = useState(false);
    const state = useSyncExternalStore(target?.subscribe ?? idleSubscribe, () => target?.notice(message?.id));
    if (!message || target?.session !== session || !state) return null;
    if (state.pending) return ui.Status("Saving to Roadmap");
    if (state.card) return h(ui.Button, { variant: "link", size: "text", onClick: openBoard },
      `${state.card.command === message.id ? "Saved to Roadmap" : "Already on Roadmap"} · ${columnName(state.card.column)}`);
    return h(ui.Actions, null, ui.Line(state.error, { role: "status" }),
      h(ui.Button, { size: "sm", onClick: () => setEditing(true) }, "Finish saving"),
      editing && h(CaptureForm, { message, session, command: true, close: () => setEditing(false) }));
  }

  function ConnectedBoard({ target, panel, bridge, identity, navTabs, tab, onTab }) {
    const list = useSyncExternalStore(
      target.session.channels.subscribeList, target.session.channels.list, target.session.channels.list,
    );
    const [data, setData] = useState(undefined);
    const [error, setError] = useState("");
    const [layout, setLayout] = useState("board");
    const [query, setQuery] = useState("");
    const [quickFilter, setQuickFilter] = useState("all");
    const [columnFilter, setColumnFilter] = useState("all");
    const [selected, setSelected] = useState(undefined);
    const [addingColumn, setAddingColumn] = useState(null);
    const [publishing, setPublishing] = useState(false);
    const [publishedMeta, setPublishedMeta] = useState(null);
    const [feedbackReports, setFeedbackReports] = useState([]);
    const [demandByRawId, setDemandByRawId] = useState(() => new Map());
    const [publishedRawIds, setPublishedRawIds] = useState(null);
    const [reportsByRawId, setReportsByRawId] = useState(() => new Map());
    const searchRef = React.useRef(null);
    const generation = React.useRef(0);
    let roadmap, channelError;
    try { roadmap = readRoadmap(target.session); }
    catch (reason) { channelError = errorText(reason); }
    const channelId = roadmap?.id;
    const roadmapName = roadmap ? `#${roadmap.name.replace(/^#/, "")}` : "#roadmap";
    const canWrite = writable(target.session, roadmap);
    const canTriage = canWrite && channelId === BLACK4_ROADMAP && staffBoard(target, identity);
    const refresh = React.useCallback(async () => {
      if (!channelId) return;
      const stamp = ++generation.current;
      try {
        const board = await target.store.readBoard();
        if (generation.current === stamp) {
          setData({ channelId, headId: board.head?.id ?? null, cards: board.cards });
          setError("");
        }
      } catch (reason) {
        if (generation.current === stamp) { setError(errorText(reason)); setData(undefined); }
      }
    }, [channelId, target]);

    const refreshStaffMeta = React.useCallback(async (force = false) => {
      if (!canTriage || !bridge || !identity) return;
      try {
        const [published, inbox] = await Promise.all([
          loadProductBoard(bridge, identity, { force }),
          bridge.call(identity, "read_product_feedback").catch(() => null),
        ]);
        if (published) setPublishedMeta(published);
        if (inbox) {
          setFeedbackReports(inbox.reports ?? []);
          setFeedbackBadgeCount(identity.generation, inbox.totalUntriaged ?? inbox.reports?.length ?? 0);
        }
      } catch {}
    }, [canTriage, bridge, identity]);

    useEffect(() => {
      if (!channelId) return;
      void refresh();
      const stop = target.session.subscribeLive(({ events }) => {
        if (events.some((event) => event.kind === 40100 && messageChannel(event) === channelId)) void refresh();
      });
      // Canvas changes do not travel on every relay's conversation stream.
      const stopReceipts = target.subscribe((state) => { if (state.card) void refresh(); });
      const timer = setInterval(() => { if (typeof document === "undefined" || document.visibilityState !== "hidden") void refresh(); }, 15000);
      return () => { ++generation.current; stop(); stopReceipts(); clearInterval(timer); };
    }, [channelId, refresh, target]);

    useEffect(() => {
      if (!canTriage) return;
      void refreshStaffMeta(false);
      const timer = setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState !== "hidden") void refreshStaffMeta(true);
      }, 60000);
      return () => clearInterval(timer);
    }, [canTriage, refreshStaffMeta]);

    const cards = channelId && data?.channelId === channelId ? data.cards : undefined;

    // Map published card demand counts, publication status, and linked reports back to local #roadmap cards via SHA-256(rawId).
    useEffect(() => {
      if (!cards?.length || !publishedMeta?.cards?.length) {
        setDemandByRawId(new Map());
        setPublishedRawIds(publishedMeta ? new Set() : null);
        setReportsByRawId(new Map());
        return;
      }
      let cancelled = false;
      const byPublic = new Map(publishedMeta.cards.map((item) => [item.id, item.upvotes ?? 0]));
      const byLinked = new Map();
      for (const report of feedbackReports) {
        if (!report.linkedCardId) continue;
        const bucket = byLinked.get(report.linkedCardId) ?? [];
        bucket.push(report);
        byLinked.set(report.linkedCardId, bucket);
      }
      Promise.all(cards.map(async (card) => [card.id, await hashPublicCardId(card.id)])).then((pairs) => {
        if (cancelled) return;
        const map = new Map();
        const pubSet = new Set();
        const linkedMap = new Map();
        for (const [rawId, pubId] of pairs) {
          if (!pubId) continue;
          if (byPublic.has(pubId)) pubSet.add(rawId);
          const count = byPublic.get(pubId) ?? 0;
          if (count > 0) map.set(rawId, count);
          const linkedList = byLinked.get(pubId);
          if (linkedList?.length) linkedMap.set(rawId, linkedList);
        }
        setDemandByRawId(map);
        setPublishedRawIds(pubSet);
        setReportsByRawId(linkedMap);
      }).catch(() => {});
      return () => { cancelled = true; };
    }, [cards, publishedMeta, feedbackReports]);

    const filteredCards = React.useMemo ? cards : cards;
    const applyQuickFilter = (listCards) => {
      if (!listCards) return [];
      if (quickFilter === "work") return listCards.filter((card) => !!card.work);
      if (quickFilter === "requested") return listCards.filter((card) => (demandByRawId.get(card.id) ?? 0) > 0);
      if (quickFilter === "needs_title") return listCards.filter((card) => card.privateSource && card.title === PRIVATE_TITLE);
      return listCards;
    };
    const scopedCards = applyQuickFilter(filteredCards);
    const matched = cards ? searchCards(scopedCards, query, (panel || layout === "list") && columnFilter !== "all" ? columnFilter : undefined) : [];
    const ordered = COLUMNS.flatMap((col) => matched.filter((card) => card.column === col.id));
    const effectiveSelected = !panel && layout === "list"
      ? (selected && ordered.some((card) => card.id === selected) ? selected : ordered[0]?.id)
      : selected;
    const current = cards?.find((card) => card.id === effectiveSelected);
    const step = stepFor(ordered, effectiveSelected, setSelected);
    const hasUnpublished = Boolean(canTriage && data?.headId && publishedMeta && publishedMeta.publication?.revision !== data.headId);

    const handleMoveCard = React.useCallback(async (cardId, targetColumn, beforeId) => {
      if (!canWrite) return;
      try {
        await target.store.move(cardId, targetColumn, beforeId);
        await refresh();
      } catch (reason) {
        setError(errorText(reason));
      }
    }, [canWrite, target, refresh]);

    const showingFeedback = !panel && canTriage && tab === "feedback";
    useEffect(() => {
      if (panel) return;
      boardCommands = {
        modalOpen: !!addingColumn || publishing,
        next: !showingFeedback && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[Math.min(idx + 1, ordered.length - 1)].id);
        } : undefined,
        previous: !showingFeedback && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[idx <= 0 ? 0 : idx - 1].id);
        } : undefined,
        focusSearch: !showingFeedback ? () => searchRef.current?.focus?.() : undefined,
        newCard: !showingFeedback && canWrite ? () => setAddingColumn("later") : undefined,
        moveSelected: !showingFeedback && canWrite && current ? (col) => {
          if (current.column !== col) void handleMoveCard(current.id, col, null);
        } : undefined,
        closeInspector: layout === "board" && selected ? () => setSelected(undefined) : undefined,
      };
      return () => { boardCommands = {}; };
    });

    // Channel drawer/tab panel: narrow drill-in list (like Buzz's ReviewPanel).
    if (panel) {
      if (current) {
        return h(ui.Surface, { label: "Roadmap" },
          h(CardInspector, {
            key: current.id, card: current, target, roadmapName, canWrite, step, refresh,
            demandCount: demandByRawId.get(current.id) ?? 0,
            publishedState: publishedRawIds ? (publishedRawIds.has(current.id) ? "published" : "draft") : null,
            linkedReports: reportsByRawId.get(current.id) ?? [],
            onBack: () => setSelected(undefined),
          }));
      }
      const panelHeader = h(ui.PanelHeader, {
        title: "Roadmap",
        actions: [
          h(ui.Button, { key: "full", size: "sm", variant: "outline", onClick: openBoard }, "Full board"),
          channelId && h(ui.IconButton, { key: "refresh", label: "Refresh roadmap", glyph: "refresh", onClick: refresh }),
          canWrite && h(ui.IconButton, { key: "add", label: "Add roadmap card", glyph: "plus", onClick: () => setAddingColumn("later") }),
        ].filter(Boolean),
      });
      const panelToolbar = cards ? h(ui.Toolbar, null,
        h(ui.SearchField, { label: "Search roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery, width: "100%" }),
        h(ui.Tabs, {
          label: "Filter by stage", value: columnFilter,
          items: [
            { value: "all", label: "All" },
            ...COLUMNS.map((col) => ({ value: col.id, label: col.label, tone: col.tone })),
          ],
          onChange: setColumnFilter,
        })) : null;
      let panelContent;
      if (channelError || error) panelContent = h(ui.Failure, { message: channelError || error, retry: channelError ? undefined : refresh });
      else if (!channelId) panelContent = list.status === "ready"
        ? h(ui.EmptyState, { glyph: "route", title: "Join #roadmap", description: "Roadmap uses the shared Canvas in a channel named #roadmap.", frame: "none" })
        : h(ui.Skeleton, { layout: "list" });
      else if (!cards) panelContent = h(ui.Skeleton, { layout: "list" });
      else {
        const visibleColumns = columnFilter === "all" ? COLUMNS : COLUMNS.filter(({ id }) => id === columnFilter);
        const groups = visibleColumns
          .map((col) => ({ ...col, items: matched.filter((card) => card.column === col.id) }))
          .filter((group) => group.items.length > 0);
        panelContent = groups.length
          ? h(ui.Stack, { gap: 4 }, ...groups.map((group) =>
              h(ui.ListGroup, { key: group.id, label: group.label, count: group.items.length },
                ...group.items.map((card) => h(ui.SelectRow, {
                  key: card.id,
                  title: card.title,
                  subtitle: previewText(card.details),
                  meta: cardRowMeta(card, target.session, demandByRawId.get(card.id) ?? 0),
                  onOpen: () => setSelected(card.id),
                })))))
          : h(ui.EmptyState, { glyph: "route", title: query ? "No matching cards" : "No cards yet", frame: "none" });
      }
      return h(ui.Surface, { label: "Roadmap" },
        h(ui.Subview, { header: panelHeader },
          panelToolbar,
          h(ui.PanelBody, null, panelContent)),
        addingColumn && canWrite && h(CardForm, {
          title: "Add roadmap card", initial: { title: "", details: "", column: addingColumn }, save: target.store.add,
          close: () => setAddingColumn(null), async onDone(card) { setAddingColumn(null); setSelected(card.id); await refresh(); },
        }));
    }

    const publishTone = hasUnpublished ? "amber" : publishedMeta?.publication ? "teal" : "neutral";
    const publishText = hasUnpublished ? "Publish · Unsaved" : publishedMeta?.publication ? "Published" : "Publish";

    const header = h(ui.PanelHeader, {
      title: "Roadmap", glyph: "route", transparent: true,
      meta: cards ? h(ui.TonePill, { tone: "teal", dot: true }, `${roadmapName} · ${cards.length} ${cards.length === 1 ? "card" : "cards"}`) : null,
      actions: [
        !showingFeedback && cards && h(ui.Tabs, {
          key: "layout", variant: "segmented", label: "View layout", value: layout,
          items: [{ value: "board", label: "Board" }, { value: "list", label: "List" }],
          onChange: setLayout,
        }),
        !showingFeedback && canTriage && h(ui.TonePill, {
          key: "publish", tone: publishTone, dot: true, size: "md",
          onClick: () => setPublishing(true),
        }, publishText),
        !showingFeedback && channelId && h(ui.IconButton, { key: "refresh", label: "Refresh roadmap", glyph: "refresh", onClick: () => { void refresh(); void refreshStaffMeta(true); } }),
        !showingFeedback && canWrite && h(ui.Button, { key: "add", size: "sm", variant: "prominent", onClick: () => setAddingColumn("later") }, "+ New card"),
      ].filter(Boolean),
    });

    const toolbar = (navTabs || (!showingFeedback && cards))
      ? h(ui.Toolbar, {
          flush: true, transparent: true,
          trailing: !showingFeedback && cards ? [
            h(ui.FilterPills, {
              key: "filter", label: "Quick filter", value: quickFilter,
              items: STAFF_FILTERS, onChange: setQuickFilter,
            }),
            (query || quickFilter !== "all") && ui.Caption(`${matched.length} of ${cards.length}`),
            h(ui.SearchField, { key: "search", inputRef: searchRef, label: "Search roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery, shortcut: "/" }),
          ].filter(Boolean) : undefined,
        },
        navTabs ? h(ui.Tabs, { label: "Roadmap view", value: tab, items: navTabs, onChange: onTab })
          : ui.Caption(`${cards?.length ?? 0} ${cards?.length === 1 ? "card" : "cards"} in ${roadmapName}`))
      : null;

    let body;
    if (showingFeedback) {
      body = h(StaffFeedbackWorkspace, { bridge, identity, target, cards, onAdded: async () => { await refresh(); await refreshStaffMeta(true); } });
    } else if (channelError || error) {
      body = h(ui.PanelBody, null, h(ui.Failure, { message: channelError || error, retry: channelError ? undefined : refresh }));
    } else if (!channelId) {
      body = list.status === "ready"
        ? h(ui.PanelBody, null, h(ui.EmptyState, {
            glyph: "route", title: "Join #roadmap",
            description: "Roadmap uses the shared Canvas in a channel named #roadmap.",
            frame: "none",
          }))
        : h(ui.Skeleton, { layout: "board" });
    } else if (!cards) {
      body = h(ui.Skeleton, { layout: layout === "list" ? "list" : "board" });
    } else {
      body = h(CardsWorkspace, {
        label: "Roadmap",
        cards: scopedCards,
        session: target.session,
        canWrite,
        layout,
        query,
        columnFilter,
        onColumnFilter: setColumnFilter,
        selected: effectiveSelected,
        onSelect: setSelected,
        onAddInColumn: canWrite ? (colId) => setAddingColumn(colId) : undefined,
        onMoveCard: canWrite ? handleMoveCard : undefined,
        demandByRawId,
        publishedIds: publishedRawIds,
        detail: current ? (narrow) => h(CardInspector, {
          key: current.id,
          card: current,
          target,
          roadmapName,
          canWrite,
          step,
          demandCount: demandByRawId.get(current.id) ?? 0,
          publishedState: publishedRawIds ? (publishedRawIds.has(current.id) ? "published" : "draft") : null,
          linkedReports: reportsByRawId.get(current.id) ?? [],
          refresh,
          onBack: narrow ? () => setSelected(undefined) : undefined,
          onClose: !narrow && layout === "board" ? () => setSelected(undefined) : undefined,
        }) : null,
      });
    }

    return h(ui.Page, {
      label: "Roadmap", fill: true, aurora: true, header,
      onFocus: () => { boardFocused = true; },
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) boardFocused = false; },
    },
      toolbar,
      body,
      canTriage && publishing && h(PublishBoard, {
        bridge, identity, target,
        onPublished: () => { void refreshStaffMeta(true); },
        close: () => setPublishing(false),
      }),
      addingColumn && canWrite && h(CardForm, {
        title: "Add roadmap card", initial: { title: "", details: "", column: addingColumn }, save: target.store.add,
        close: () => setAddingColumn(null), async onDone(card) { setAddingColumn(null); setSelected(card.id); await refresh(); },
      }));
  }

  function RoadmapBadge() {
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const badge = useSyncExternalStore(subscribeFeedbackBadge, () => feedbackBadge, () => feedbackBadge);
    if (!identity?.staff || badge.generation !== identity.generation || badge.count <= 0) return null;
    return h(ui.CountBadge, { count: badge.count, label: `${badge.count} customer feedback reports waiting` });
  }

  function Board({ panel = false }) {
    const snapshot = useSyncExternalStore(relayService.subscribe, relayService.snapshot, relayService.snapshot);
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const badge = useSyncExternalStore(subscribeFeedbackBadge, () => feedbackBadge, () => feedbackBadge);
    const bizCache = useSyncExternalStore(subscribeBusinesses, readBusinessCache, readBusinessCache);
    const [view, setView] = useState(null);
    const select = (tab) => setView({ scope: snapshot.scope, tab });
    const isBlack4Community = originKey(snapshot.origin) === BLACK4_ORIGIN;
    const customerCapable = !!bridge && hasCustomerRoadmap(bridge);

    useEffect(() => {
      if (bridge && identity && customerCapable) void loadBusinesses(bridge, identity);
    }, [bridge, identity, customerCapable]);

    const businesses = identity && bizCache.generation === identity.generation ? bizCache.list : [];
    const activeBusiness = !isBlack4Community && identity && bizCache.generation === identity.generation
      ? businessForOrigin(bizCache, snapshot.origin)
      : null;
    const target = runtime;
    const connected = snapshot.status === "ready" && snapshot.session === target?.session;
    const canTriage = connected && !!bridge && staffBoard(target, identity);
    const engagement = hasEngagement(bridge);
    const untriagedCount = identity && badge.generation === identity.generation ? badge.count : 0;

    const showCustomerDefault = customerCapable && (
      (!isBlack4Community) || (isBlack4Community && !!identity?.staff)
    );
    const defaultTab = showCustomerDefault ? "customer" : (isBlack4Community ? "local" : "product");
    const tab = view && view.scope === snapshot.scope ? view.tab : defaultTab;

    const customerTabLabel = isBlack4Community
      ? "Customer roadmaps"
      : (activeBusiness ? `${activeBusiness.name} roadmap` : "Customer roadmap");

    const navTabs = !panel && bridge
      ? (isBlack4Community
          ? [
              ...(customerCapable && identity?.staff ? [{ value: "customer", label: customerTabLabel }] : []),
              { value: "local", label: "Black 4 roadmap" },
              { value: "product", label: "Public view" },
              ...(canTriage ? [{ value: "feedback", label: "Feedback", count: untriagedCount }] : []),
            ]
          : [
              ...(customerCapable ? [{ value: "customer", label: customerTabLabel }] : []),
              { value: "product", label: "Black 4 public roadmap" },
              ...(!customerCapable && engagement && identity ? [{ value: "my-reports", label: "My reports" }] : []),
              ...(!customerCapable && connected ? [{ value: "local", label: "Community roadmap" }] : []),
            ])
      : null;

    const viewKey = `${snapshot.scope ?? ""}:${identity?.generation ?? "signed-out"}`;

    if (panel && customerCapable && !isBlack4Community && identity && activeBusiness) {
      return h(CustomerRoadmapBoard, {
        key: `${viewKey}:panel`, bridge, identity, target: connected ? target : null, panel: true,
        isBlack4Community: false, activeBusiness, businesses, navTabs: null, tab: "customer", onTab: select,
      });
    }
    if (!panel && bridge && customerCapable && tab === "customer") {
      return h(CustomerRoadmapBoard, {
        key: `${viewKey}:customer`, bridge, identity, target: connected ? target : null, panel: false,
        isBlack4Community, activeBusiness, businesses, navTabs, tab, onTab: select,
      });
    }
    if (!panel && bridge && (tab === "product" || tab === "my-reports")) {
      return h(ProductBoard, { key: viewKey, bridge, identity, navTabs, tab, onTab: select });
    }
    if (connected) {
      return h(ConnectedBoard, { key: viewKey, target, panel, bridge, identity, navTabs, tab: tab === "feedback" && !canTriage ? "local" : tab, onTab: select });
    }
    return h(ui.Page, { label: "Roadmap", header: h(ui.PanelHeader, { title: "Roadmap", glyph: "route" }) },
      h(ui.EmptyState, { glyph: "route", title: "Open a Buzz community", frame: "none" }));
  }

  ctx.pages.register({
    id: "board", title: "Roadmap", primary: true, placement: "dock", layout: "workspace",
    icon: ui.glyphImage("route"), badge: RoadmapBadge, component: Board,
  });
  ctx.panels.register({
    id: "board", title: "Roadmap", matches: (target) => target === PANEL,
    component: () => h(Board, { panel: true }), channelPlacement: "tab",
    channelLauncher: ({ context, available, toggle, pressed }) => {
      if (context?.channelName?.replace(/^#/, "").toLowerCase() !== "roadmap" || !available()) return null;
      return h(ui.IconButton, { glyph: "route", label: "Open Roadmap", "aria-expanded": pressed,
        "data-channel-panel-toggle": "", onClick: () => toggle(PANEL) });
    },
  });
  ctx.conversation.registerMessageAction({
    id: "save-to-roadmap", title: "Save to roadmap",
    matches: (message, session) => runtime?.session === session && !!message.content.trim()
      && (!message.delivery || ["accepted", "seen"].includes(message.delivery)) && message.audience !== "agents",
    component: CaptureForm,
  });
  if (PLUGIN !== "ai.black4") {
    ctx.conversation.registerMessageAction({
      id: "send-product-feedback", title: "Send to Black 4",
      matches: (message, session) => !connection()?.handlesFeedback && runtime?.session === session && !!connection()?.snapshot()
        && !!message.content.trim() && (!message.delivery || ["accepted", "seen"].includes(message.delivery)),
      component: FeedbackFromMessage,
    });
    ctx.agents.addInstructions({
      id: "product-feedback",
      when: (agent) => !connection()?.handlesFeedback && runtime?.active() && originKey(agent.relay) === originKey(runtime.origin)
        && originKey(runtime.origin) !== BLACK4_ORIGIN && connection()?.snapshot()?.staff === false,
      text: "When a person runs into a concrete Black 4 product problem or feature gap, first call roadmap_search_product with their message's Buzz event ID to see if Black 4 already tracks or shipped it. If it is already on the roadmap, tell them its current stage (Now, Next, Later, or Done) and offer to let them +1 or add their context. Otherwise offer a reviewed draft in a separate reply, starting with the plain line Black 4 feedback draft, then a short title on the next line, optional Category: bug|feature|connector and Impact: blocking|annoying|idea lines, a blank line, and a concise description with expected and observed behavior. Omit credentials, private conversation links and unrelated business information. Tell the person they can click Review & send to Black 4 right below the draft (or choose Send to Black 4 from the draft message’s menu). Never send feedback on their behalf.",
    });
  }
  ctx.conversation.registerAccessory({ id: "roadmap-receipt", title: "Roadmap receipt", placement: "message", component: CommandReceipt });
  ctx.conversation.registerAccessory({ id: "feedback-draft", title: "Black 4 feedback draft", placement: "message", component: FeedbackDraftCard });
  const currentAgentTarget = (client, context) => {
    const target = runtime;
    const agent = agentsService.snapshot().running.find((item) => item.key === client.key);
    if (!target?.active() || !agent || client.owner !== target.viewer
      || originKey(agent.relay) !== originKey(target.origin) || typeof context.channel !== "string" || !CHANNEL.test(context.channel))
      throw new Error("Use Roadmap in the owner's current Buzz community.");
    client.signal?.throwIfAborted();
    return target;
  };
  const ownerRequestError = "Use the owner's recent, signed Roadmap request in this conversation.";
  const readOwnerRequest = async (target, client, context, id) => {
    if (typeof id !== "string" || !HEX.test(id)) throw new Error(ownerRequestError);
    const request = (await client.query([{ kinds: [9], ids: [id], "#h": [context.channel], limit: 1 }])).find((event) =>
      event.id === id && event.kind === 9 && event.pubkey === target.viewer && messageChannel(event) === context.channel);
    client.signal?.throwIfAborted();
    if (!request || Math.abs(Date.now() / 1000 - request.created_at) > 900) throw new Error(ownerRequestError);
    return request;
  };

  ctx.agents.addTool({
    name: "roadmap_search",
    description: "Search the current community roadmap by keywords or exact card ID, including Done. Omit the query to list cards. Pass the ID of the owner's request about the roadmap in its channel.",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", pattern: "^[0-9a-f]{64}$" },
        query: { type: "string", maxLength: 200 },
        column: { type: "string", enum: COLUMNS.map(({ id }) => id) },
      },
      required: ["request_id"],
      additionalProperties: false,
    },
    async call(client, context, args) {
      const target = currentAgentTarget(client, context);
      if (target.store.getChannel().id !== context.channel)
        throw new Error("Open the roadmap channel to search its cards.");
      const request = await readOwnerRequest(target, client, context, args.request_id);
      if (!/\broadmap\b/i.test(request.content)) throw new Error(ownerRequestError);
      const cards = await target.store.read();
      client.signal?.throwIfAborted();
      const matches = searchCards(cards, args.query ?? "", args.column);
      const results = matches.slice(0, 15).map(({ id, title, details, column, source, work }) => {
        const summary = lookupText(args.query ?? "") === id ? details : details.slice(0, 480).toWellFormed();
        return {
          id, title, column, details: summary, ...(summary.length < details.length && { detailsTruncated: true }),
          ...(source && { source: messageLink(source) }), ...(work && { work: messageLink(work) }),
        };
      });
      return JSON.stringify({ total: matches.length, cards: results, truncated: results.length < matches.length });
    },
  });

  ctx.agents.addTool({
    name: "roadmap_search_product",
    description: "Search Black 4's published product roadmap (Now, Next, Later, Done) before drafting product feedback or bug reports. Pass the ID of the owner's recent message in this conversation.",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", pattern: "^[0-9a-f]{64}$" },
        query: { type: "string", maxLength: 200 },
        column: { type: "string", enum: COLUMNS.map(({ id }) => id) },
      },
      required: ["request_id"],
      additionalProperties: false,
    },
    async call(client, context, args) {
      const target = currentAgentTarget(client, context);
      await readOwnerRequest(target, client, context, args.request_id);
      const bridge = connection();
      const identity = bridge?.snapshot?.();
      if (!bridge || !identity) throw new Error("Sign in to Black 4 in Buzz to search the Black 4 product roadmap.");
      const board = await loadProductBoard(bridge, identity);
      client.signal?.throwIfAborted();
      const matches = searchCards(board?.cards ?? [], args.query ?? "", args.column);
      const results = matches.slice(0, 15).map(({ id, title, details, column, upvotes, shippedAt }) => {
        const summary = lookupText(args.query ?? "") === id ? details : details.slice(0, 480).toWellFormed();
        return {
          id, title, column, details: summary,
          ...(summary.length < details.length && { detailsTruncated: true }),
          ...(typeof upvotes === "number" && { upvotes }),
          ...(shippedAt && { shippedAt }),
        };
      });
      return JSON.stringify({
        published: !!board?.publication,
        total: matches.length,
        cards: results,
        truncated: results.length < matches.length,
      });
    },
  });

  ctx.agents.addTool({
    name: "roadmap_capture",
    description: "Save an idea from the owner's explicit “Add that to the roadmap” request in this conversation. Use the request message ID. Returns the saved card or what the owner needs to confirm.",
    inputSchema: {
      type: "object", properties: { command_id: { type: "string", pattern: "^[0-9a-f]{64}$" } },
      required: ["command_id"], additionalProperties: false,
    },
    async call(client, context, args) {
      const target = currentAgentTarget(client, context);
      const command = await readOwnerRequest(target, client, context, args.command_id);
      if (!commandOf(command)) throw new Error(ownerRequestError);
      const card = await target.capture(command);
      if (!card) throw new Error("Roadmap is unavailable in this community.");
      return `${card.command === command.id ? "Saved to Roadmap" : "Already on Roadmap"} · ${columnName(card.column)}: ${card.title}`;
    },
  });
  ctx.agents.addInstructions({
    id: "roadmap-capture",
    text: "Two roadmaps exist: each business's Customer Roadmap (list_roadmap_items / save_roadmap_item in Black 4 MCP) and the Black 4 Public Roadmap (roadmap_search_product). Customer roadmap tickets carry both a human owner (ownerPubkey/ownerName) and an executing agent (agentPubkey/agentName) so both stay intact on the card together. When someone asks what is on the roadmap for them or their team, call list_roadmap_items filtered by their ownerPubkey, your agentPubkey, or the businessId. Whenever a person asks to add, update, or track an item, decision, blocker, onboarding step, or request on their business's roadmap (for example “add that to the roadmap”), first call list_roadmap_items (including Done) to avoid duplicates, then call save_roadmap_item with businessId, title, details, stage (now/next/later/done), kind (decision/blocker/onboarding/request/task), waitingOn (black4/customer/none), ownerPubkey/ownerName and/or agentPubkey/agentName when assigned, and sourceUrl (buzz://message?channel=...&id=...) when from a public channel. Never copy private conversation text into a shared ticket. When in Black 4's #roadmap channel, call roadmap_search before adding a card, or roadmap_capture when your owner says “Add that to the roadmap”.",
  });
}
