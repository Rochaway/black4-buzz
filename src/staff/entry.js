// Staff pages use Core's live sign-in. The direct machine permission belongs
// to this plugin. Core never reads a credential from Staff or exposes a token.
export const inject = ["react", "host", "relay", "agents", "pages", "panels", "conversation", "navigation"];

export const STAFF_HOSTS = Object.freeze([
  Object.freeze({ id: "commerce", label: "Commerce Mac", kind: "hardware",
    transport: "direct_door", door: "https://black4-commerce-01.tail50b7f0.ts.net", canManage: true }),
]);

export function apply(ctx) {
  let core;
  let bridge;
  let unsubscribe;
  let fleet;
  let deviceReporting;
  let roadmap;
  let closingRoadmap = Promise.resolve();
  let pendingRoadmap = false;
  let stopped = false;
  let updates;
  const lookup = (name) => { try { return ctx.reflect?.get?.(name); } catch { return undefined; } };
  const readDevice = (viewer) => fleetDevice(ctx.agents, viewer, lookup("black4SubscriptionUsage")?.snapshot);
  const readLocalQuotas = () => lookup("black4SubscriptionUsage")?.quotas?.() ?? [];
  const disposeRoadmap = () => {
    if (!roadmap) return;
    const scope = roadmap;
    roadmap = null;
    closingRoadmap = Promise.resolve().then(() => scope.dispose()).catch(() => {});
  };
  const useRoadmap = () => !stopped && bridge?.active() && !lookup("black4Roadmap")?.inCore && !lookup("pluginStatus")?.on?.("black4.roadmap");
  const refresh = () => {
    deviceReporting?.sync();
    if (bridge?.active() && !stopped) {
      fleet?.offer();
      if (!updates) {
        updates = createUpdateWatch({
          pluginId: "ai.black4.staff", label: "Black 4 Staff", pauseTools: false,
          updates: lookup("pluginInstaller")?.updates, notices: lookup("notices"),
          storage: (() => { try { return globalThis.localStorage; } catch { return undefined; } })(),
        });
        updates.start();
      }
    } else {
      fleet?.withdraw();
      updates?.stop();
      updates = null;
    }
    if (!useRoadmap()) disposeRoadmap();
    else if (!roadmap && !pendingRoadmap) {
      pendingRoadmap = true;
      void closingRoadmap.then(() => {
        pendingRoadmap = false;
        if (useRoadmap() && !roadmap) roadmap = ctx.plugin({
          name: "black4-staff-roadmap",
          inject,
          apply: applyStaffRoadmap,
        });
      }).catch((error) => console.warn("[black4-staff] Roadmap:", error));
    }
  };
  const detach = () => {
    unsubscribe?.();
    unsubscribe = null;
    updates?.stop();
    updates = null;
    fleet?.dispose();
    fleet = null;
    deviceReporting?.dispose();
    deviceReporting = null;
    disposeRoadmap();
    bridge?.dispose();
    bridge = null;
  };
  const connect = () => {
    if (stopped) return;
    const next = lookup("black4Staff");
    if (next === core) return;
    core = next;
    detach();
    if (!core) return;
    bridge = core.attach({ hosts: STAFF_HOSTS, request: (input) => ctx.host.request(input) });
    deviceReporting = fleetDeviceReporting({
      scope: () => bridge?.deviceReportingKey?.() ?? null,
      call: (name, args) => bridge.deviceReporting(name, args),
      readQuotas: () => bridge?.canSaveSubscriptionAccount?.() ? readLocalQuotas() : [],
      readDevice: () => {
        const viewer = bridge?.viewerKey?.();
        const device = readDevice(viewer);
        return { ...device, device: device.device.filter((agent) => agent.owner?.pubkey === viewer) };
      },
    });
    fleet = fleetSlot(ctx, { ...bridge, readDevice, deviceReporting, readLocalQuotas,
      readLocalProviderQuotas: (providers) => lookup("black4SubscriptionUsage")?.refreshQuotas?.(providers) ?? [],
      report: (error) => console.warn("[black4-staff] Command Center:", error) });
    unsubscribe = bridge.subscribe(refresh);
    refresh();
  };
  ctx.effect(() => {
    const off = ctx.on?.("internal/service", (name) => {
      if (name === "black4Staff") connect();
      else if (name === "black4Roadmap") refresh();
    });
    const offStatus = lookup("pluginStatus")?.subscribe?.(refresh);
    connect();
    return () => {
      stopped = true;
      off?.();
      offStatus?.();
      detach();
    };
  });
}
