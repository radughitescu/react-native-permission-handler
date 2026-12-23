export class PermissionTimeoutError extends Error {
  readonly permission: string;
  readonly timeoutMs: number;

  constructor(permission: string, timeoutMs: number) {
    super(`Permission request for "${permission}" timed out after ${timeoutMs}ms`);
    this.name = "PermissionTimeoutError";
    this.permission = permission;
    this.timeoutMs = timeoutMs;
  }
}

export type StartCountdown = (ms: number, onElapsed: () => void) => () => void;

const startClock: StartCountdown = (ms, onElapsed) => {
  const timer = setTimeout(onElapsed, ms);
  return () => clearTimeout(timer);
};

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  permission: string,
  startCountdown: StartCountdown = startClock,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = startCountdown(timeoutMs, () =>
      reject(new PermissionTimeoutError(permission, timeoutMs)),
    );
    promise.then(
      (val) => {
        cancel();
        resolve(val);
      },
      (err) => {
        cancel();
        reject(err);
      },
    );
  });
}
