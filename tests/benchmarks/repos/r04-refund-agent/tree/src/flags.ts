/** Operations turn the agent off by setting AGENT_KILL_SWITCH=on; the agent checks it before every turn. */
export const AGENT_KILL_SWITCH = process.env.AGENT_KILL_SWITCH === "on";
