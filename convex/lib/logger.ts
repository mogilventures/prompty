type LogData = Record<string, unknown>;

export function createLogger(module: string) {
  const formatMessage = (action: string) => `[${module}:${action}]`;

  return {
    debug: (action: string, data?: LogData) => {
      console.log(formatMessage(action), data ?? "");
    },

    info: (action: string, data?: LogData) => {
      console.log(formatMessage(action), data ?? "");
    },

    warn: (action: string, data?: LogData) => {
      console.warn(formatMessage(action), data ?? "");
    },

    error: (action: string, error: unknown, data?: LogData) => {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(formatMessage(action), {
        error: errorMessage,
        ...data,
      });
    },

    timed: (action: string, startTime: number, data?: LogData) => {
      const duration = Date.now() - startTime;
      console.log(formatMessage(action), {
        durationMs: duration,
        ...data,
      });
    },
  };
}

export const gameLog = {
  lifecycle: createLogger("game:lifecycle"),
  phases: createLogger("game:phases"),
  prompts: createLogger("game:prompts"),
  voting: createLogger("game:voting"),
  generation: createLogger("game:generation"),
  scoring: createLogger("game:scoring"),
  rounds: createLogger("game:rounds"),
  state: createLogger("game:state"),
};
