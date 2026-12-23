export async function runCallback(callback: (() => void) | undefined): Promise<void> {
  callback?.();
}
