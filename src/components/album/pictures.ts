import type { PictureId } from '~/config/tuppence';
import type { Picture } from './engrave';

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
const rays = (x: number, y: number, r0: number, r1: number, n: number, from = 0, turn = 360) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((from + (turn * i) / n) * Math.PI) / 180;
    return `M${x + Math.cos(a) * r0} ${y + Math.sin(a) * r0}L${x + Math.cos(a) * r1} ${y + Math.sin(a) * r1}`;
  }).join('');

/** 40 small scenes, 1 for each kind of service. All drawn here by hand. */
export const pictures: Record<PictureId, Picture> = {
  tv: (b) => {
    b.sky(0.42, 0.18, 78).ground(78, 0.4, 0.7);
    b.cut('M22 84L17 94H22L30 84ZM78 84L83 94H78L70 84Z', { from: 0.8 });
    b.cut('M14 32Q14 28 18 28H82Q86 28 86 32V81Q86 85 82 85H18Q14 85 14 81Z', { from: 0.35, to: 0.85, cut: 'up' });
    b.cut('M20 38Q20 34 24 34Q44 32 62 34Q66 34 66 38Q68 56 66 74Q66 79 62 79Q44 81 24 79Q20 79 20 74Q18 56 20 38Z', { from: 0.02, to: 0.3, at: 50, cut: 'flat', line: 1.4 });
    b.cut('M22 70L34 54L43 64L51 50L65 72V76Q44 79 22 76Z', { from: 0.35, to: 0.75, at: 90, cut: 'rise', line: 0.6 });
    b.ball(54, 44, 4.5, { from: 0, to: 0.1 });
    b.ball(76, 42, 5, { to: 0.7 }).ball(76, 56, 5, { to: 0.7 }).line('M72 66H80M72 70H80M72 74H80', 1.1);
    b.line('M50 28L32 9M50 28L68 7', 1.4).ball(32, 9, 1.8).ball(68, 7, 1.8);
  },
  gramophone: (b) => {
    b.sky(0.4, 0.12, 80).ground(80, 0.45, 0.7);
    b.cut('M50 68Q74 66 73 50Q72 42 64 40L67 36Q79 40 79 51Q79 71 50 73Z', { from: 0.5, to: 0.9 });
    b.cut('M68 41Q50 46 30 58Q22 44 28 26Q34 10 50 6Q56 26 68 41Z', { from: 0.12, to: 0.85, at: 20, cut: 'rise', line: 1.2 });
    b.cut('M30 58Q14 48 18 28Q24 8 50 6Q40 18 36 32Q32 46 30 58Z', { from: 0.75, to: 0.3, at: 10, cut: 'fall', line: 1.2 });
    b.line('M68 41Q44 34 26 26M68 41Q42 42 22 42M68 41Q48 26 36 13M68 41Q54 22 44 8', 0.7);
    b.cut('M24 72H76L80 88H20Z', { from: 0.3, to: 0.8, cut: 'up' }).cut('M16 88H84V93H16Z', { from: 0.6, to: 0.9 });
    b.cut('M28 70A22 5 0 1 1 72 70A22 5 0 1 1 28 70Z', { from: 0.5, to: 0.95, cut: 'flat' });
    b.line('M80 78H88V84', 1.6).ball(88, 85, 2);
  },
  radio: (b) => {
    b.sky(0.35, 0.15, 80).ground(80, 0.4, 0.68);
    b.cut('M18 88V46Q18 14 50 14Q82 14 82 46V88Z', { from: 0.35, to: 0.85, cut: 'up', line: 1.3 });
    b.cut('M25 60V46Q25 21 50 21Q75 21 75 46V60Z', { from: 0.08, to: 0.4, cut: 'fall', line: 1 });
    b.dot('M34 60V32L38 27V60ZM48 60V21H52V60ZM62 60V27L66 32V60Z').line('M25 46H75', 2.2);
    b.cut(box(28, 66, 26, 12), { from: 0, to: 0.15, cut: 'flat' }).line('M31 72H51M34 69V75M38 70V74M42 69V75M46 70V74', 0.6).line('M44 67V77', 1.2);
    b.ball(65, 72, 6, { to: 0.8 }).line(rays(65, 72, 6.5, 8.5, 12), 0.6);
  },
  headphones: (b) => {
    b.sky(0.35, 0.12, 74).ground(74, 0.35, 0.68);
    b.cut('M50 88Q34 78 14 82V58Q34 54 50 64Q66 54 86 58V82Q66 78 50 88Z', { from: 0.02, to: 0.18, cut: 'flat', line: 1.2 });
    b.cut('M50 88V64Q38 56 26 56Q44 66 44 85Z', { from: 0.1, to: 0.6, cut: 'up', line: 0.5 });
    b.line('M20 65Q32 63 42 69M20 71Q32 69 42 75M58 69Q68 63 80 65M58 75Q68 69 80 71', 0.7);
    b.cut('M24 50Q22 12 50 12Q78 12 76 50L70 50Q71 19 50 19Q29 19 30 50Z', { from: 0.4, to: 0.9, cut: 'fall', line: 1.1 });
    b.cut('M18 38Q18 32 25 32H32V62H25Q18 62 18 55Z', { from: 0.3, to: 0.8, cut: 'up', line: 1.1 });
    b.cut('M82 38Q82 32 75 32H68V62H75Q82 62 82 55Z', { from: 0.4, to: 0.95, cut: 'up', line: 1.1 });
  },
  newspaper: (b) => {
    b.sky(0.4, 0.15, 76).ground(76, 0.4, 0.7);
    b.cut('M78 26L88 32V86Q88 91 82 91H74Z', { from: 0.5, to: 0.8, cut: 'up' });
    b.cut('M14 18H78V91H20Q14 91 14 85Z', { from: 0, to: 0.12, at: 40, cut: 'flat', line: 1.3 });
    b.dot('M20 24H72V31H20Z').line('M20 35H72M20 37H72', 0.7);
    b.cut(box(20, 42, 26, 22), { from: 0.45, to: 0.08, at: 90, cut: 'flat' });
    b.cut('M20 64V56L28 49L35 57L40 53L46 59V64Z', { from: 0.4, to: 0.85, cut: 'rise', line: 0.5 }).ball(39, 47, 2.4, { from: 0, to: 0.05 });
    b.line('M51 44H72M51 48H72M51 52H68M51 56H72M51 60H70M51 64H72M20 70H46M20 74H46M20 78H42M20 82H46M51 70H72M51 74H69M51 78H72M51 82H64', 1.1);
  },
  books: (b) => {
    b.sky(0.4, 0.15, 82).ground(82, 0.45, 0.72);
    b.cut('M14 72H78V86H14Q10 79 14 72Z', { from: 0.35, to: 0.8, cut: 'flat', line: 1.2 }).cut('M76 74H80V84H76Z', { from: 0.02, line: 0.7 });
    b.cut('M22 58H86V72H22Q18 65 22 58Z', { from: 0.7, to: 0.3, cut: 'up', line: 1.2 }).line('M34 58V72M37 58V72M70 58V72M73 58V72', 0.8);
    b.cut('M18 46H74V58H18Q15 52 18 46Z', { from: 0.12, to: 0.5, cut: 'rise', line: 1.2 }).line('M30 46V58M62 46V58', 1.4);
    b.cut('M34 43L56 12L70 21L49 46Z', { from: 0.4, to: 0.85, cut: 'fall', line: 1.2 }).cut('M49 46L70 21L74 24L54 46Z', { from: 0.02, to: 0.15, line: 0.8 });
    b.line('M41 39L60 14M45 42L65 17', 0.7);
  },
  cloud: (b) => {
    b.sky(0.55, 0.2, 90);
    b.cut('M-20 90L16 58L34 76L56 50L82 74L120 52V130H-20Z', { from: 0.5, to: 0.85, at: 90, cut: 'rise', line: 0.9 });
    b.cut('M56 50L66 59L58 62L52 72L46 62Z', { from: 0, to: 0.08, line: 0.5 });
    b.cut('M18 48Q8 47 9 38Q10 30 20 30Q21 16 35 15Q46 14 51 23Q58 16 67 20Q75 24 75 31Q90 30 91 40Q91 49 80 49Q50 51 18 48Z', { from: 0, to: 0.4, at: 80, cut: 'flat', line: 1.3 });
    b.line('M27 33Q32 25 41 28M51 23Q46 26 46 32M60 34Q66 28 75 31M20 40Q28 44 38 41', 0.8);
    b.line('M30 55V62M42 55V60M56 54V60M70 55V63', 0.9);
  },
  key: (b) => {
    b.sky(0.3, 0.55, 160);
    b.cut(circle(50, 50, 46), { from: 0.04, to: 0.1, cut: 'flat', line: 0.8 }).line(rays(50, 50, 40, 45, 60), 0.6);
    b.cut(`${circle(33, 33, 18)}${circle(33, 33, 8.5)}`, { from: 0.1, to: 0.9, at: 45, cut: 'fall', line: 1.3 });
    b.line(circle(33, 33, 13), 0.6);
    b.cut('M42 47L47 42L82 77L77 82L74 79L69 84L64 79L69 74L66 71L60 77L55 72L61 66Z', { from: 0.15, to: 0.85, at: -45, cut: 'rise', line: 1.3 });
  },
  lighthouse: (b) => {
    b.sky(0.72, 0.3, 74);
    b.cut('M50 21L-30 2V34Z', { from: 0.02, to: 0.05, cut: 'flat', line: 0 }).cut('M50 21L130 6V38Z', { from: 0.02, to: 0.05, cut: 'flat', line: 0 });
    b.ground(74, 0.3, 0.7).line('M-20 80Q-10 77 0 80T20 80M60 84Q70 81 80 84T100 84M4 90Q14 87 24 90', 0.9);
    b.cut('M24 84Q30 72 44 74L62 72Q74 74 80 86Q52 94 24 84Z', { from: 0.5, to: 0.9, cut: 'rise', line: 1 });
    b.cut('M43 30H57L62 76H38Z', { from: 0.02, to: 0.6, cut: 'up', line: 1.2 });
    b.cut('M42 40H58L59.2 51H40.8ZM39.8 61H60.2L61.4 71H38.7Z', { from: 0.5, to: 0.95, cut: 'fall', line: 0.6 });
    b.cut(box(40, 27, 20, 3.5), { from: 0.8 }).cut(box(44.5, 16, 11, 11), { from: 0, to: 0.1 }).line('M50 16V27M44.5 21H55.5', 0.7);
    b.cut('M42 16L50 8L58 16Z', { from: 0.6, to: 0.95 }).line('M50 8V4', 1);
  },
  kettlebell: (b) => {
    b.sky(0.3, 0.12, 78).ground(78, 0.35, 0.7);
    b.cut('M34 46Q22 14 50 14Q78 14 66 46L58 44Q66 23 50 23Q34 23 42 44Z', { from: 0.2, to: 0.85, cut: 'fall', line: 1.3 });
    b.ball(50, 62, 27, { from: 0.08, to: 0.95 }).cut('M34 84H66L64 89H36Z', { from: 0.9 });
    b.cut(circle(50, 62, 12.5), { from: 0.02, to: 0.1, cut: 'flat', line: 1 }).line('M44 57V67M44 62L50 57M44 62L50 67M54 57V65Q54 67 57 67', 1.7);
  },
  mountain: (b) => {
    b.sky(0.5, 0.1, 80).ball(76, 22, 8, { from: 0, to: 0.04 });
    b.cut('M-20 90L8 54L22 66L36 46L60 78V90Z', { from: 0.25, to: 0.4, at: 90, cut: 'flat', line: 0.7 });
    b.cut('M10 92L50 16L92 92Z', { from: 0.12, to: 0.2, cut: 'rise', line: 1.2 });
    b.cut('M50 16L92 92H58L52 70L58 56L48 42Z', { from: 0.6, to: 0.92, cut: 'fall', line: 0.8 });
    b.cut('M50 16L62 38L56 36L53 43L48 36L43 41L38 38Z', { from: 0, to: 0.05, line: 0.8 });
    b.ground(88, 0.6, 0.8).cut('M18 90L23 74L28 90ZM27 91L31 79L35 91ZM74 90L79 72L84 90ZM84 91L88 80L92 91Z', { from: 0.75, to: 0.95, cut: 'up', line: 0.6 });
    b.line('M50 16V8', 0.9).dot('M50 8L58 10.5L50 13Z');
  },
  lotus: (b) => {
    b.sky(0.35, 0.1, 68).ground(68, 0.25, 0.65).line('M8 76H32M66 78H92M20 88H44M58 90H80', 0.8);
    b.cut('M50 72Q20 74 8 52Q28 50 42 64ZM50 72Q80 74 92 52Q72 50 58 64Z', { from: 0.5, to: 0.8, cut: 'rise', line: 1.1 });
    b.cut('M48 72Q24 64 22 36Q40 42 48 60ZM52 72Q76 64 78 36Q60 42 52 60Z', { from: 0.1, to: 0.6, at: 90, cut: 'fall', line: 1.1 });
    b.cut('M50 73Q32 56 36 28Q48 40 50 52Q52 40 64 28Q68 56 50 73Z', { from: 0.05, to: 0.55, at: 90, cut: 'up', line: 1.1 });
    b.cut('M50 74Q34 48 50 18Q66 48 50 74Z', { from: 0, to: 0.45, at: 90, cut: 'up', line: 1.2 }).line('M50 28V66M46 40Q45 52 48 64M54 40Q55 52 52 64', 0.6);
    b.cut('M22 78Q50 66 78 78Q50 88 22 78Z', { from: 0.5, to: 0.9, cut: 'flat', line: 1 });
  },
  moon: (b) => {
    b.sky(0.92, 0.45, 66);
    b.cut(circle(50, 32, 27), { from: 0.5, cut: 'flat', line: 0 }).cut(circle(50, 32, 22), { from: 0.28, cut: 'flat', line: 0 });
    b.ball(50, 32, 16, { from: 0, to: 0.12 }).line('M43 27Q46 25 48 28M53 36Q57 34 59 38M44 38Q46 40 49 39', 0.7);
    b.cut('M-30 66V56L-4 50L14 58L30 52L44 60L62 54L80 60L104 48L130 58V66Z', { from: 0.85, to: 0.95, cut: 'up', line: 0.6 });
    b.cut(box(-60, 66, 220, 60), { from: 0.45, to: 0.85, at: 90, cut: 'flat', line: 0.6 });
    b.cut('M40 69H60L58 72H42ZM36 75H64L61 78H39ZM42 81H58L56 84H44ZM45 88H55V90H45Z', { from: 0, line: 0 });
    b.line('M84 98V72M88 98V66M92 98V74', 1).dot('M86.6 66H89.4V74H86.6ZM82.6 72H85.4V79H82.6ZM90.6 74H93.4V81H90.6Z');
  },
  shoe: (b) => {
    b.sky(0.35, 0.12, 76).ground(76, 0.35, 0.7);
    b.cut('M14 34L36 32Q40 46 52 50L76 58Q90 62 89 74H14Q10 54 14 34Z', { from: 0.05, to: 0.55, at: 60, cut: 'fall', line: 1.4 });
    b.cut('M14 34L24 33Q24 54 14 66Q11 50 14 34Z', { from: 0.6, to: 0.8, cut: 'up', line: 0.8 }).cut('M66 74Q66 62 78 59Q90 63 89 74Z', { from: 0.5, to: 0.85, cut: 'rise', line: 0.8 });
    b.cut('M10 74H91Q91 84 82 84H18Q10 84 10 74Z', { from: 0.02, to: 0.2, cut: 'flat', line: 1.3 }).line('M12 79H89', 0.7).line('M18 84V81M26 84V81M34 84V81M42 84V81M50 84V81M58 84V81M66 84V81M74 84V81', 1);
    b.line('M35 41L45 37M39 47L50 42M45 51L56 46M52 54L62 50', 1.7).line('M28 72Q34 58 58 66', 1.8);
  },
  carrot: (b) => {
    b.sky(0.3, 0.1, 160);
    b.cut('M48 34Q34 22 36 6Q46 12 50 26Q50 8 60 2Q66 14 56 30Q68 16 80 20Q76 32 58 36Z', { from: 0.3, to: 0.75, at: 90, cut: 'up', line: 1 });
    b.cut('M38 38Q46 30 58 34Q66 38 62 48Q54 74 34 96Q30 60 38 38Z', { from: 0.1, to: 0.8, cut: 'flat', line: 1.3 });
    b.line('M37 46Q44 49 48 47M54 44Q58 46 62 45M35 58Q41 60 45 58M46 68Q50 69 53 66M35 78Q39 79 42 77', 0.9);
    b.ball(24, 68, 15, { from: 0.05, to: 0.85 }, 0.95).line('M24 54Q22 48 16 46M24 54Q28 48 26 44', 1.2).line('M18 82L16 92', 1);
    b.cut('M66 58Q80 50 88 64Q92 82 76 90Q62 84 62 72Q61 62 66 58Z', { from: 0.03, to: 0.5, cut: 'up', line: 1.1 }).line('M70 60Q66 74 76 89M80 57Q84 74 76 89', 0.7).line('M76 54Q74 46 80 42', 1.5);
  },
  coffeepot: (b) => {
    b.sky(0.35, 0.14, 80).ground(80, 0.4, 0.7);
    b.line('M76 36Q92 36 90 52Q88 66 72 66', 4.5).cut('M30 42L14 34L12 39L28 60Z', { from: 0.3, to: 0.7, cut: 'fall', line: 1.1 });
    b.cut('M33 26H67L76 80Q50 88 24 80Z', { from: 0.05, to: 0.85, cut: 'up', line: 1.3 });
    b.cut('M29.6 46H70.4L72 55H28Z', { from: 0.55, to: 0.95, cut: 'fall', line: 0.7 });
    b.cut('M32 26Q34 16 50 15Q66 16 68 26Z', { from: 0.2, to: 0.75, cut: 'rise', line: 1.1 }).ball(50, 11, 4, { to: 0.8 });
    b.line('M10 29Q6 24 10 19T10 9M18 26Q14 21 18 16', 1.1);
  },
  teapot: (b) => {
    b.sky(0.35, 0.14, 78).ground(78, 0.4, 0.7);
    b.line('M74 44Q92 36 91 54Q90 68 73 68', 4).cut('M30 66Q16 62 14 42L8 38L16 34Q24 40 32 50Z', { from: 0.25, to: 0.65, cut: 'rise', line: 1.2 });
    b.ball(52, 58, 27, { from: 0.03, to: 0.85 }, 0.88).cut('M38 80H66L68 86H36Z', { from: 0.7, to: 0.9 });
    b.cut('M36 36Q38 28 52 27Q66 28 68 36Q52 41 36 36Z', { from: 0.2, to: 0.7, cut: 'flat', line: 1.1 }).ball(52, 24, 3.6, { to: 0.8 });
    b.line('M52 50V68M44 54Q52 48 60 54M42 62Q52 56 62 62M47 47L52 50L57 47', 1);
  },
  bottle: (b) => {
    b.sky(0.35, 0.12, 80).ground(80, 0.4, 0.7);
    b.cut('M34 10H46V32Q56 40 56 52V88H24V52Q24 40 34 32Z', { from: 0.55, to: 0.98, cut: 'up', line: 1.3 });
    b.cut(box(33, 8, 14, 8), { from: 0.3, to: 0.7 }).cut(box(24, 54, 32, 22), { from: 0, to: 0.1, cut: 'flat', line: 1 }).line('M29 60H51M32 64H48M34 70H46', 1);
    b.cut('M62 46H84Q86 66 73 67Q60 66 62 46Z', { from: 0.02, to: 0.15, cut: 'flat', line: 1.1 }).cut('M62 54H84Q84 65 73 66Q62 65 62 54Z', { from: 0.5, to: 0.85, cut: 'rise', line: 0.6 });
    b.line('M73 67V86M64 88Q73 84 82 88Z', 1.4);
    b.ball(14, 84, 4, { to: 0.9 }).ball(8, 78, 4, { to: 0.9 }).ball(17, 77, 4, { to: 0.9 });
  },
  pot: (b) => {
    b.sky(0.35, 0.14, 80).ground(80, 0.4, 0.7);
    b.line('M36 26Q30 20 36 14T36 2M50 24Q44 18 50 12T50 0M64 26Q58 20 64 14T64 2', 1.2);
    b.cut('M8 50H20V57H8ZM80 50H92V57H80Z', { from: 0.7, to: 0.9 });
    b.cut('M18 44H82V72Q82 88 66 88H34Q18 88 18 72Z', { from: 0.08, to: 0.88, cut: 'up', line: 1.3 });
    b.cut('M16 44Q18 32 50 31Q82 32 84 44Z', { from: 0.1, to: 0.7, cut: 'flat', line: 1.2 }).ball(50, 29, 4, { to: 0.85 });
    b.line('M20 62H80M20 65H80', 0.7);
  },
  bread: (b) => {
    b.sky(0.3, 0.12, 76).ground(76, 0.35, 0.65).cut('M4 78H96V84H4Z', { from: 0.15, to: 0.4, cut: 'flat', line: 1 });
    b.cut('M10 62Q10 34 50 34Q90 34 90 62Q90 78 78 78H22Q10 78 10 62Z', { from: 0.1, to: 0.8, at: 70, cut: 'rise', line: 1.4 });
    b.cut('M26 42Q36 48 34 64Q24 58 26 42ZM44 37Q55 44 52 62Q42 54 44 37ZM63 38Q73 46 70 63Q60 55 63 38Z', { from: 0, to: 0.1, line: 1.1 });
    b.line('M84 30Q80 16 70 8', 1.1).cut('M70 8Q74 4 78 8Q76 13 70 8ZM74 13Q80 9 84 13Q81 18 74 13ZM78 19Q85 16 88 21Q84 25 78 19ZM74 13Q70 16 67 13Q70 9 74 13ZM79 20Q75 24 71 20Q74 16 79 20Z', { from: 0.25, to: 0.6, line: 0.8 });
  },
  cat: (b) => {
    b.sky(0.4, 0.15, 78).ground(78, 0.4, 0.68);
    b.line('M72 80Q92 80 90 62Q88 50 82 54', 5);
    b.cut('M34 50Q24 62 26 86H74Q78 62 64 48Z', { from: 0.45, to: 0.95, cut: 'up', line: 1.2 });
    b.cut('M27 12L40 20Q49 17 58 20L71 12L70 36Q68 52 49 53Q30 52 28 36Z', { from: 0.3, to: 0.8, at: 60, cut: 'rise', line: 1.3 });
    b.cut('M35 33Q39 28 43 33Q39 37 35 33ZM55 33Q59 28 63 33Q59 37 55 33Z', { from: 0, line: 0.9 }).line('M39 30.5V35.5M59 30.5V35.5', 1.4);
    b.cut('M42 43Q49 37 56 43Q55 51 49 51Q43 51 42 43Z', { from: 0, line: 0 }).dot('M46.5 41H51.5L49 44Z').line('M49 44V47M45 48Q47 49 49 47Q51 49 53 48', 0.9);
    b.cut('M40 58Q49 54 57 58Q56 72 49 76Q42 72 40 58Z', { from: 0.02, to: 0.1, line: 0 });
    b.cut('M12 80H34L31 90H15Z', { from: 0.05, to: 0.4, cut: 'flat', line: 1.2 });
  },
  razor: (b) => {
    b.sky(0.3, 0.12, 160);
    b.cut(circle(50, 50, 47), { from: 0.04, to: 0.08, cut: 'flat', line: 0 });
    b.cut('M22 16L78 16L82 24H18Z', { from: 0.1, to: 0.6, cut: 'fall', line: 1.2 }).cut(box(20, 24, 60, 4), { from: 0, line: 0.9 }).cut('M20 28H80L76 34H24Z', { from: 0.5, to: 0.95, cut: 'up', line: 1.1 });
    b.cut(box(46, 34, 8, 14), { from: 0.05, to: 0.7, cut: 'flat' });
    b.cut('M44 48H56V86Q56 92 50 92Q44 92 44 86Z', { from: 0.08, to: 0.9, cut: 'flat', line: 1.3 }).line('M44 56L56 62M44 62L56 68M44 68L56 74M44 74L56 80M56 56L44 62M56 62L44 68M56 68L44 74M56 74L44 80', 0.9);
  },
  mortar: (b) => {
    b.sky(0.32, 0.12, 80).ground(80, 0.4, 0.68);
    b.cut('M58 44L82 8Q88 4 92 9Q94 14 90 18L68 46Z', { from: 0.1, to: 0.7, at: 40, cut: 'fall', line: 1.2 });
    b.cut('M44 44Q26 40 22 20Q40 18 48 34ZM52 42Q42 22 52 6Q64 18 58 42Z', { from: 0.25, to: 0.7, cut: 'rise', line: 1 }).line('M27 24Q38 32 47 43M53 12Q53 28 55 42', 0.8);
    b.cut('M16 42H84L82 50H18Z', { from: 0.05, to: 0.4, cut: 'flat', line: 1.2 });
    b.cut('M20 50H80Q78 72 62 78V84H72V90H28V84H38V78Q22 72 20 50Z', { from: 0.05, to: 0.85, cut: 'up', line: 1.3 });
  },
  tulip: (b) => {
    b.sky(0.35, 0.08, 160);
    b.line('M50 46Q52 70 48 98', 2.6).line('M22 50Q28 74 44 98M80 46Q74 74 54 98', 1.8);
    b.cut('M49 90Q30 82 26 62Q44 68 49 90ZM51 86Q56 66 74 58Q72 78 51 86Z', { from: 0.35, to: 0.8, cut: 'rise', line: 1 });
    b.cut('M34 14L43 24L50 10L57 24L66 14Q72 44 50 48Q28 44 34 14Z', { from: 0.1, to: 0.75, cut: 'up', line: 1.3 }).line('M43 24Q42 38 50 48M57 24Q58 38 50 48', 0.9);
    b.cut('M10 30L17 36L22 26L27 36L33 31Q36 50 22 53Q8 50 10 30ZM69 28L75 34L80 23L85 33L92 27Q94 48 80 50Q67 47 69 28Z', { from: 0.3, to: 0.85, cut: 'fall', line: 1.1 });
  },
  globe: (b) => {
    b.sky(0.35, 0.14, 82).ground(82, 0.4, 0.7);
    b.ball(50, 42, 29, { from: 0.02, to: 0.55, cut: 'flat' });
    b.cut('M30 26Q38 16 48 18L50 26L44 30L46 38L38 44L30 40L25 44Q23 34 30 26ZM56 34L68 30L77 36Q79 48 72 58L64 60L58 52L60 44ZM38 52L48 54L47 64L41 69Q32 62 38 52Z', { from: 0.55, to: 0.9, cut: 'rise', line: 0.8 });
    b.line('M50 13Q28 42 50 71M50 13Q72 42 50 71M22 34Q50 40 78 34M22 50Q50 56 78 50', 0.6);
    b.line('M66 8Q92 24 84 52Q76 74 50 77', 2.6).cut('M46 77H54V84H46ZM32 84H68L72 91H28Z', { from: 0.4, to: 0.9, cut: 'up' });
    b.ball(67, 8, 2.4).ball(33, 76, 0.1);
  },
  owl: (b) => {
    b.sky(0.75, 0.4, 160).ball(80, 18, 9, { from: 0, to: 0.05 });
    b.cut('M-20 80Q30 74 120 82V88Q40 82 -20 88Z', { from: 0.6, to: 0.9, cut: 'flat', line: 1 });
    b.cut('M28 22L40 26Q50 23 60 26L72 22Q76 40 73 58Q70 80 50 84Q30 80 27 58Q24 40 28 22Z', { from: 0.25, to: 0.75, cut: 'up', line: 1.4 });
    b.cut('M36 54Q50 48 64 54Q64 76 50 80Q36 76 36 54Z', { from: 0.02, to: 0.15, line: 0.8 }).line('M42 59L45 62L48 59M52 59L55 62L58 59M41 66L44 69L47 66M50 66L53 69L56 66M46 73L49 76L52 73', 0.9);
    b.cut(circle(40, 40, 9.5), { from: 0, to: 0.1, line: 1.1 }).cut(circle(60, 40, 9.5), { from: 0, to: 0.1, line: 1.1 });
    b.dot(circle(41, 40, 4.6)).dot(circle(59, 40, 4.6)).line(rays(40, 40, 6.5, 9, 14) + rays(60, 40, 6.5, 9, 14), 0.5);
    b.cut('M47 45H53L50 53Z', { from: 0.6 }).line('M43 80V87M46 81V88M54 81V88M57 80V87', 1.6);
  },
  compass: (b) => {
    b.sky(0.28, 0.1, 160);
    b.line('M12 82A46 46 0 0 1 88 82', 0.9).line('M20 88A40 40 0 0 1 80 88', 0.5);
    b.cut('M47 22L52 24L30 90L26 94L27 87Z', { from: 0.1, to: 0.8, cut: 'rise', line: 1.2 }).cut('M53 22L48 24L70 88L74 94L74 86Z', { from: 0.5, to: 0.95, cut: 'fall', line: 1.2 });
    b.ball(50, 20, 8, { from: 0.05, to: 0.8 }).cut(box(47.5, 4, 5, 9), { from: 0.2, to: 0.8, cut: 'flat' });
    b.line('M37 62Q50 54 63 62', 2.2).ball(50, 57.5, 2.6).dot(circle(50, 20, 2));
    b.cut('M4 94H96V99H4Z', { from: 0.1, to: 0.3, cut: 'flat', line: 0.9 }).line(Array.from({ length: 22 }, (_, i) => `M${8 + i * 4} 94V${i % 5 ? 96 : 97.6}`).join(''), 0.6);
  },
  typewriter: (b) => {
    b.sky(0.35, 0.14, 82).ground(82, 0.4, 0.7);
    b.cut('M30 6H70V34H30Z', { from: 0, to: 0.08, cut: 'flat', line: 1.1 }).line('M36 13H64M36 18H60M36 23H64', 0.9);
    b.cut('M14 30H86V40H14Z', { from: 0.3, to: 0.9, at: 90, cut: 'flat', line: 1.2 }).ball(11, 35, 4.5, { to: 0.9 }).ball(89, 35, 4.5, { to: 0.9 });
    b.cut('M22 40H78L82 60H18Z', { from: 0.4, to: 0.85, cut: 'up', line: 1.2 }).cut('M36 44H64L62 52H38Z', { from: 0.05, to: 0.2, line: 0.8 });
    b.cut('M18 60H82L90 88H10Z', { from: 0.15, to: 0.5, at: 90, cut: 'flat', line: 1.3 });
    for (let row = 0; row < 3; row++) for (let i = 0; i < 8; i++) b.ball(24 + i * 7.4 - row * 1.2 + (i - 3.5) * row * 0.5, 66 + row * 7, 2.6, { from: 0, to: 0.5, line: 0.8 });
  },
  quill: (b) => {
    b.sky(0.3, 0.1, 78).ground(78, 0.35, 0.65);
    b.cut('M10 92L22 74H78L90 92Z', { from: 0, to: 0.1, cut: 'flat', line: 1.1 }).line('M28 80H60M25 85H54', 0.8);
    b.cut('M62 66H88V84Q88 90 82 90H68Q62 90 62 84Z', { from: 0.4, to: 0.95, cut: 'up', line: 1.2 }).cut(box(67, 59, 16, 7), { from: 0.2, to: 0.7 });
    b.cut('M34 72Q30 30 68 4Q74 26 60 44Q52 56 40 60Z', { from: 0.02, to: 0.6, cut: 'rise', line: 1.2 }).line('M30 84Q40 42 66 8', 1.4);
    b.line('M40 50L52 48M43 42L58 38M47 34L63 28M52 25L67 18M39 56L46 56', 0.8);
  },
  antenna: (b) => {
    b.sky(0.5, 0.12, 82).ground(82, 0.45, 0.7);
    b.line('M36 18A20 20 0 0 0 36 40M29 12A30 30 0 0 0 29 46M64 18A20 20 0 0 1 64 40M71 12A30 30 0 0 1 71 46M22 6A40 40 0 0 0 22 52M78 6A40 40 0 0 1 78 52', 1.5);
    b.line('M50 28L32 90M50 28L68 90', 2.4).line('M46 42H54M43 52H57M40 63H60M37 74H63M46 42L57 52L40 63L63 74M54 42L43 52L60 63L37 74', 1.2);
    b.ball(50, 28, 4.2, { to: 0.9 }).cut('M66 78H88V90H66Z', { from: 0.1, to: 0.5, cut: 'up', line: 1 }).cut('M63 78L77 70L91 78Z', { from: 0.6, to: 0.9 });
  },
  envelope: (b) => {
    b.sky(0.35, 0.15, 160);
    b.cut('M10 26H90V80H10Z', { from: 0.03, to: 0.16, at: 40, cut: 'flat', line: 1.4 });
    b.cut('M10 80L42 50H58L90 80Z', { from: 0.12, to: 0.4, at: 90, cut: 'rise', line: 1 });
    b.cut('M10 26H90L54 58Q50 61 46 58Z', { from: 0.02, to: 0.5, at: 90, cut: 'fall', line: 1.3 });
    b.ball(50, 58, 9, { from: 0.35, to: 0.95 }).line('M46 58L49 61L55 55', 1.4);
  },
  camera: (b) => {
    b.sky(0.35, 0.14, 82).ground(82, 0.4, 0.7);
    b.cut('M34 20H62L66 30H30Z', { from: 0.3, to: 0.75, cut: 'up', line: 1.1 }).cut('M10 30H90V84H10Z', { from: 0.4, to: 0.85, cut: 'up', line: 1.4 });
    b.cut('M10 30H90V40H10Z', { from: 0.02, to: 0.25, cut: 'flat', line: 1 }).cut(box(72, 24, 10, 6), { from: 0.5, to: 0.9 });
    b.ball(50, 60, 21, { from: 0.02, to: 0.6 }).ball(50, 60, 15, { from: 0.6, to: 0.98 }).ball(50, 60, 8, { from: 0.2, to: 0.98 }).cut(circle(46, 56, 2.4), { from: 0, line: 0 });
    b.line(rays(50, 60, 17, 20, 30), 0.6).ball(80, 48, 3, { to: 0.7 });
  },
  knight: (b) => {
    b.sky(0.35, 0.14, 160);
    b.cut('M-60 74L160 74V160H-60Z', { from: 0.05, line: 0.6 });
    b.cut('M-10 74H12L4 84H-20ZM34 74H56L56 84H30ZM78 74H100L108 84H82ZM4 84H30L26 98H-6ZM56 84H82L90 98H56Z', { from: 0.7, to: 0.8, cut: 'flat', line: 0.4 });
    b.cut('M34 72Q32 56 44 46Q34 48 26 52L22 46L34 26Q36 16 46 12L48 6L54 11Q74 18 72 46Q70 60 68 72Z', { from: 0.05, to: 0.85, cut: 'fall', line: 1.4 });
    b.line('M56 14Q66 24 65 46M60 13Q71 25 69 48M54 18Q60 26 60 40', 0.9).dot(circle(43, 26, 1.9)).line('M26 48L31 45', 1.1);
    b.cut('M30 72H72V78H30Z', { from: 0.2, to: 0.7, cut: 'flat', line: 1.1 }).cut('M24 78H78L82 90H20Z', { from: 0.3, to: 0.95, cut: 'up', line: 1.3 });
  },
  umbrella: (b) => {
    b.sky(0.55, 0.28, 160).line('M10 8L4 26M26 2L22 14M90 6L84 22M96 34L90 54M8 60L2 80M20 72L14 90M78 66L72 84M92 70L86 88M66 78L62 92', 1);
    b.line('M50 14V80Q50 90 42 90Q35 90 35 83', 2.6);
    b.cut('M8 54Q10 16 50 14Q90 16 92 54Q84 47 76 54Q69 46 62 54Q56 46 50 54Q44 46 38 54Q31 46 24 54Q16 47 8 54Z', { from: 0.05, to: 0.75, cut: 'up', line: 1.4 });
    b.cut('M24 54Q28 24 50 14Q42 28 38 54Q31 46 24 54ZM62 54Q58 28 50 14Q72 24 76 54Q69 46 62 54Z', { from: 0.5, to: 0.92, cut: 'fall', line: 0.9 }).line('M50 14V8', 2);
  },
  car: (b) => {
    b.sky(0.4, 0.12, 74).ground(74, 0.35, 0.7).cut('M-30 74V60L-10 54L10 62L30 50L56 62L80 52L130 66V74Z', { from: 0.3, cut: 'flat', line: 0.5 });
    b.cut('M28 46Q32 28 42 28H62Q72 28 78 46Z', { from: 0.3, to: 0.7, cut: 'up', line: 1.3 }).cut('M34 45Q36 33 43 33H50V45ZM54 33H61Q68 33 72 45H54Z', { from: 0, to: 0.2, cut: 'flat', line: 0.8 });
    b.cut('M8 60Q8 48 20 47H80Q93 48 93 62V74H8Z', { from: 0.15, to: 0.8, at: 70, cut: 'flat', line: 1.4 }).line('M52 47V72M56 53H61', 1).ball(12, 57, 3, { from: 0, to: 0.3 });
    b.ball(27, 75, 11, { from: 0.7, to: 0.95 }).ball(27, 75, 5.5, { from: 0, to: 0.5 }).ball(74, 75, 11, { from: 0.7, to: 0.95 }).ball(74, 75, 5.5, { from: 0, to: 0.5 });
  },
  bicycle: (b) => {
    b.sky(0.35, 0.08, 78).ground(82, 0.4, 0.7);
    for (const x of [25, 75]) b.cut(circle(x, 64, 20), { from: 0.05, line: 0 }).line(circle(x, 64, 19), 2.4).line(circle(x, 64, 16.6), 0.6).line(rays(x, 64, 2, 17, 18), 0.45).ball(x, 64, 2.4, { to: 0.9 });
    b.line('M25 64L40 34H68L48 64H25M40 34L48 64M75 64L66 26', 2.6).line('M66 26H60M66 26L76 24Q80 28 76 31', 2.2).line('M40 34L38 27', 2.2).dot('M30 24Q38 21 46 25L45 28Q37 27 31 28Z');
    b.ball(48, 64, 4.5, { to: 0.8 }).line('M48 64L53 72M50 72H57', 1.6);
  },
  train: (b) => {
    b.sky(0.4, 0.12, 80).ground(80, 0.45, 0.7).line('M20 100L36 80M80 100L64 80M10 90H90M0 97H100', 1.6);
    b.cut('M44 14H56L58 4H42Z', { from: 0.6, to: 0.95, cut: 'up' }).cut('M58 4Q70 -6 84 2Q98 -4 104 8Q90 14 78 9Q66 14 58 4Z', { from: 0, to: 0.35, at: 90, line: 1 });
    b.cut(box(22, 60, 56, 10), { from: 0.6, to: 0.9, cut: 'up', line: 1.1 }).ball(50, 40, 27, { from: 0.1, to: 0.8 }).ball(50, 40, 21, { from: 0.05, to: 0.45, cut: 'flat' });
    b.line(rays(50, 40, 23, 25.4, 24), 1).ball(50, 40, 6, { to: 0.9 }).line('M50 40L62 52M36 40H64', 1.2).ball(50, 16, 5.5, { from: 0, to: 0.3 });
    b.cut('M28 70H72L80 88H20Z', { from: 0.3, to: 0.9, cut: 'fall', line: 1.2 }).line('M36 70L30 88M44 70L41 88M56 70L59 88M64 70L70 88', 1.1).ball(27, 65, 4, { from: 0, to: 0.4 }).ball(73, 65, 4, { from: 0, to: 0.4 });
  },
  telephone: (b) => {
    b.sky(0.35, 0.14, 80).ground(80, 0.4, 0.7);
    b.cut('M34 36H66Q70 56 84 74V86H16V74Q30 56 34 36Z', { from: 0.35, to: 0.92, cut: 'up', line: 1.4 });
    b.cut('M30 30H36V40H30ZM64 30H70V40H64Z', { from: 0.8 });
    b.cut('M12 34Q10 16 50 16Q90 16 88 34Q88 40 80 40H72Q66 40 66 33Q66 28 50 28Q34 28 34 33Q34 40 28 40H20Q12 40 12 34Z', { from: 0.2, to: 0.85, at: 70, cut: 'fall', line: 1.4 });
    b.ball(50, 62, 16, { from: 0, to: 0.3, cut: 'flat' });
    for (let i = 0; i < 10; i++) { const a = ((i * 30 - 210) * Math.PI) / 180; b.dot(circle(50 + Math.cos(a) * 11, 62 + Math.sin(a) * 11, 2.1)); }
    b.ball(50, 62, 5.5, { from: 0.1, to: 0.7 });
  },
  padlock: (b) => {
    b.sky(0.3, 0.12, 82).ground(82, 0.4, 0.7);
    b.cut('M28 46V32Q28 10 50 10Q72 10 72 32V46H63V32Q63 19 50 19Q37 19 37 32V46Z', { from: 0.1, to: 0.8, cut: 'flat', line: 1.3 });
    b.cut('M20 44H80V80Q80 88 72 88H28Q20 88 20 80Z', { from: 0.15, to: 0.88, cut: 'up', line: 1.4 }).line('M25 49H75V80Q75 83 72 83H28Q25 83 25 80Z', 0.7);
    b.cut(circle(50, 66, 11), { from: 0.02, to: 0.1, cut: 'flat', line: 1 }).dot(`${circle(50, 63, 3.6)}M48 64H52L54 73H46Z`);
    b.dot(circle(29, 53, 1.3)).dot(circle(71, 53, 1.3)).dot(circle(29, 79, 1.3)).dot(circle(71, 79, 1.3));
  },
  fern: (b) => {
    b.sky(0.3, 0.06, 160);
    const leaf = (x: number, y: number, dx: number, dy: number) => {
      const [nx, ny] = [-dy * 0.2, dx * 0.2];
      b.cut(`M${x} ${y}Q${x + dx * 0.5 + nx} ${y + dy * 0.5 + ny} ${x + dx} ${y + dy}Q${x + dx * 0.5 - nx} ${y + dy * 0.5 - ny} ${x} ${y}Z`, { from: 0.25, to: 0.8, cut: dx > 0 ? 'rise' : 'fall', line: 0.8 });
    };
    for (let i = 0; i < 11; i++) {
      const t = i / 11;
      const x = 46 + Math.sin(t * 1.7) * 10;
      const y = 90 - t * 78;
      const size = 38 * (1 - t) ** 0.8 * Math.min(1, 0.55 + t * 3) + 3;
      leaf(x, y, -size, -size * 0.42);
      leaf(x, y - 3, size, -size * 0.3);
    }
    b.line('M44 98Q46 60 56 10', 1.7).line('M56 10Q58 2 64 5Q67 9 62 11Q59 11 60 8', 1.4);
  }
};
