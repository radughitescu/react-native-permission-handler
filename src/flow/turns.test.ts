import { expect, it, vi } from "vitest";
import { forgetTurns, takeTurn } from "./turns";

const settle = () => new Promise((resolve) => setImmediate(resolve));

function line() {
  const order: string[] = [];
  const join = (name: string, giveWay = () => {}) => {
    const turn = takeTurn(giveWay);
    void turn.ready.then((isMine) => order.push(isMine ? name : `${name} left`));
    return turn;
  };
  return { order, join };
}

it("gives one turn after the other, in the order of arrival", async () => {
  const { order, join } = line();
  const first = join("first");
  const second = join("second");
  const third = join("third");
  const whose = () => [first, second, third].map((turn) => turn.isMine());
  await settle();
  expect(order).toEqual(["first"]);
  expect(whose()).toEqual([true, false, false]);

  first.release();
  expect(whose()).toEqual([false, true, false]);
  await settle();
  expect(order).toEqual(["first", "second"]);

  second.release();
  third.release();
  await settle();
  expect(order).toEqual(["first", "second", "third"]);
});

it("skips those who left while they waited, and tells them", async () => {
  const { order, join } = line();
  const first = join("first");
  join("second").release();
  const third = join("third");
  await settle();

  first.release();
  await settle();

  expect(order).toEqual(["first", "second left", "third"]);
  third.release();
});

it("is not confused by a second release", async () => {
  const { order, join } = line();
  const first = join("first");
  const second = join("second");
  join("third").release();

  await settle();
  first.release();
  first.release();
  await settle();
  const fourth = join("fourth");
  await settle();

  expect(order).toEqual(["first", "third left", "second"]);
  second.release();
  fourth.release();
});

it("tells the one whose turn it is that somebody waits", async () => {
  const { join } = line();
  const [holder, waiting] = [vi.fn(), vi.fn()];
  const first = join("first", holder);
  expect(holder).not.toHaveBeenCalled();

  const second = join("second", waiting);
  const third = join("third");

  expect(holder).toHaveBeenCalledTimes(2);
  expect(waiting).not.toHaveBeenCalled();
  for (const turn of [first, second, third]) turn.release();
});

it("lets those who wait knock again, but not the one whose turn it is", () => {
  const { join } = line();
  const holder = vi.fn();
  const first = join("first", holder);
  const second = join("second");
  holder.mockClear();

  second.knock();
  expect(holder).toHaveBeenCalledTimes(1);

  first.knock();
  second.release();
  second.knock();
  expect(holder).toHaveBeenCalledTimes(1);
  first.release();
});

it("ends every wait when the line is forgotten", async () => {
  const { order, join } = line();
  const first = join("first");
  const second = join("second");
  await settle();
  forgetTurns();
  await settle();
  expect(order).toEqual(["first", "second left"]);
  expect([first, second].map((turn) => turn.isLost())).toEqual([true, true]);

  const third = join("third");
  expect(third.isLost()).toBe(false);
  third.release();
  await settle();
  expect(order).toEqual(["first", "second left", "third"]);
});
