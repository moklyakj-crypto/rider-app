// Размер игрового экрана. Телефон, который держат вертикально, показывает игру повёрнутой набок:
// Safari на iPhone не даёт сайту самому повернуть экран, а у многих поворот ещё и заблокирован.
export const screen = { W: 0, H: 0, turned: false };
const coarse = matchMedia('(pointer: coarse)');

export function layout() {
  const w = innerWidth, h = innerHeight, turned = coarse.matches && h > w && w <= 600;
  Object.assign(screen, turned ? { W: h, H: w, turned } : { W: w, H: h, turned });
  document.body.classList.toggle('turned', turned);
  document.body.style.width = turned ? `${h}px` : '';
  document.body.style.height = turned ? `${w}px` : '';
}
layout();

// Точка окна в координатах игрового экрана
export const local = (x: number, y: number) => (screen.turned ? { x: y, y: screen.H - x } : { x, y });
// Левый верхний угол элемента в тех же координатах
export const corner = (r: DOMRect) => (screen.turned ? local(r.right, r.top) : { x: r.left, y: r.top });
