export interface Turn {
  ready: Promise<boolean>;
  isMine: () => boolean;
  isLost: () => boolean;
  knock: () => void;
  release: () => void;
}

interface Place {
  answer: (isMine: boolean) => void;
  giveWay: () => void;
}

const line: Place[] = [];

export function forgetTurns(): void {
  for (const place of line.splice(0)) place.answer(false);
}

export function takeTurn(giveWay: () => void): Turn {
  const place: Place = { answer: () => {}, giveWay };
  const ready = new Promise<boolean>((resolve) => {
    place.answer = resolve;
  });
  const knock = () => {
    if (line.indexOf(place) > 0) line[0]?.giveWay();
  };

  line.push(place);
  if (line[0] === place) place.answer(true);
  knock();

  return {
    ready,
    isMine: () => line[0] === place,
    isLost: () => !line.includes(place),
    knock,
    release() {
      const position = line.indexOf(place);
      if (position < 0) return;
      line.splice(position, 1);
      place.answer(false);
      if (position === 0) line[0]?.answer(true);
    },
  };
}
