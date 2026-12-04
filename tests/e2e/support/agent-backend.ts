// Everything this function touches must be defined inside it: Playwright injects its
// source into the page, so a module-scope closure would not survive the trip.
export function installAgentBackend(): void {
  const handlers = window.__E2E__?.handlers;
  if (!handlers) return;

  // The agent write switch lives in Rust (`agent_writes_allowed`); the fake keeps it
  // in memory so the settings toggle has something honest to flip.
  let allowed = false;
  handlers['agent_writes_allowed'] = () => allowed;
  handlers['agent_writes_set_allowed'] = (args) => {
    if (Object.keys(args).length !== 1 || typeof args['allowed'] !== 'boolean') {
      throw `unknown args ${Object.keys(args).join(', ')}`;
    }
    allowed = args['allowed'];
    return allowed;
  };
}
