// Must be evaluated before Prism's core: without this Prism rewrites every <code> element on the
// page as soon as it loads.
const scope = globalThis as { Prism?: { manual?: boolean } };
scope.Prism = { ...scope.Prism, manual: true };
