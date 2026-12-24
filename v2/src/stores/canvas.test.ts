import { expect, test } from 'vitest';
import { openCanvasWith } from './canvas';

function setup() {
  let send: (items: Map<string, string>) => void = () => undefined;
  const canvas = openCanvasWith((onChange) => {
    send = onChange;
    return () => undefined;
  });
  return { canvas, send: (items: Record<string, string>) => send(new Map(Object.entries(items))), now: () => canvas.items.value && Object.fromEntries(canvas.items.value) };
}

test('own changes show at once and an answer about an earlier state does not take them back', () => {
  const { canvas, send, now } = setup();
  expect(now()).toBeUndefined();
  send({ a: '1', b: '1' });
  canvas.show(new Map([['a', '2']]));
  canvas.show(new Map([['a', '3'], ['b', null]]));
  expect(now()).toEqual({ a: '3' });
  // The listener answers for the first change only.
  send({ a: '2', b: '1' });
  expect(now()).toEqual({ a: '3' });
  send({ a: '3' });
  expect(now()).toEqual({ a: '3' });
  // It has arrived: what another device writes now counts.
  send({ a: '9', c: '1' });
  expect(now()).toEqual({ a: '9', c: '1' });
});

test('a refused change goes back; a newer one of the same item stays', () => {
  const { canvas, send, now } = setup();
  send({ a: '1' });
  const refuse = canvas.show(new Map([['a', '2'], ['b', '2']]));
  canvas.show(new Map([['b', '3']]));
  refuse();
  expect(now()).toEqual({ a: '1', b: '3' });
});
