export type TankKind = 't34' | 't55' | 't90';
export interface TankSpec {
  name: string; note: string; number: string;
  /** скорость вперёд, м/с; поворот корпуса, рад/с; перезарядка, с; урон снаряда; радиус взрыва, м */
  speed: number; turn: number; reload: number; damage: number; splash: number;
}
export const TANKS: Record<TankKind, TankSpec> = {
  t34: { name: 'Т-34', note: 'самый быстрый', number: '34', speed: 13.5, turn: 2.25, reload: 1, damage: 1, splash: 3.2 },
  t55: { name: 'Т-55А', note: 'стреляет чаще', number: '55', speed: 11.5, turn: 1.9, reload: 0.75, damage: 1, splash: 3.2 },
  t90: { name: 'Т-90', note: 'двойной урон', number: '90', speed: 10.5, turn: 1.75, reload: 1.2, damage: 2, splash: 4.2 },
};
export const TANK_KINDS = Object.keys(TANKS) as TankKind[];
