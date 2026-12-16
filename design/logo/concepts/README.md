# Hellen H-node — математика и SVG

PNG не генерируем: смотрим SVG в браузере.

## Базовая геометрия

Canvas 256×256; ромб `r=42`:

```text
C=(128,128); T=(128,86); R=(170,128); B=(128,170); L=(86,128)
```

Для правого верхнего треугольника:

```text
n=(1,-1)/√2; u=(1,1)/√2
E = R + g·n
L = r√2 - g
A = E - L·u          # A_y = T_y = 86
O = (E.x + outer_dx, outer_y)
```

`g=8`, `outer_dx=36`, `outer_y=2` — выбранный `w1`-вариант.
Фоновый треугольник:

```text
A' = reflect(A, perpendicular bisector of O-E)
dark = (O, E, A')
```

## Файлы

- `s4a-mirror-w1-deep.svg` — выбранная база (`deep`, `#3f78b8` / `#74b9ff`);
- `s4a-mirror-w1-deep-round16.svg`, `...-round24.svg`, `...-round32.svg` —
  скруглённая форма (radius 16/24/32) на базе deep, чтобы читалось как оси;
- `s1*`, `s4*` — ранние геометрические референсы;
- `generate.py` — генератор базовых `s1a-c/s4a-c` по правилам.

## Свернутые/изогнутые оси (deep)

Базовая геометрия w1-deep; стороны заменены квадратичными кривыми:
`outer_curve` изгибает общую внешнюю сторону, `inner_curve` — внутренние.

- `s4a-mirror-w1-deep-curve-a.svg` — умеренный изгиб;
- `s4a-mirror-w1-deep-curve-b.svg` — выраженные «лепестки»/оси;
- `s4a-mirror-w1-deep-curve-c.svg` — более свернутая форма (inner concave).
