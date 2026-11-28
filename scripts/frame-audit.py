# Confere os quadros de todas as folhas de animação (src/assets/art + src/art/sprites.json):
# - quadro vazio (só a sombra);
# - quadro com dois corpos grandes (pose duplicada, recorte errado da folha);
# - desenho que atravessa a divisa entre dois quadros (recorte errado);
# - quadro muito menor ou maior que os outros da mesma criatura.
# Uso: python3 scripts/frame-audit.py [nome ...]   (imprime só o que achar estranho)
import json, sys
from PIL import Image
import numpy as np
from collections import deque


def components(mask):
    """Tamanhos das manchas ligadas (máscara reduzida 3× para ir rápido)."""
    m = mask[::3, ::3]
    h, w = m.shape
    seen = np.zeros_like(m, dtype=bool)
    sizes = []
    for y, x in zip(*np.nonzero(m)):
        if seen[y, x]:
            continue
        q = deque([(y, x)])
        seen[y, x] = True
        n = 0
        while q:
            cy, cx = q.popleft()
            n += 1
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        sizes.append(n * 9)
    return sorted(sizes, reverse=True)

sprites = json.load(open('src/art/sprites.json'))
names = sys.argv[1:] or [k for k, v in sprites.items() if v.get('frames', 1) > 1]
bad = 0
for name in names:
    meta = sprites[name]
    n = meta.get('frames', 1)
    slots = meta.get('slots', [str(i) for i in range(n)])
    im = np.array(Image.open(f'src/assets/art/{name}.png').convert('RGBA'))
    h, w = im.shape[:2]
    fw = w // n
    areas = []
    notes = []
    for i in range(n):
        a = im[:, i * fw:(i + 1) * fw, 3]
        solid = a > 200  # o corpo (a sombra é translúcida)
        area = int(solid.sum())
        areas.append(area)
        sizes = components(solid)
        slot = slots[i] if i < len(slots) else str(i)
        if area < 0.02 * fw * h:
            notes.append(f'{slot}: VAZIO')
            continue
        if len(sizes) > 1 and sizes[1] > 0.25 * sizes[0] and sizes[1] > 0.01 * fw * h:
            notes.append(f'{slot}: DOIS CORPOS ({int(sizes[0])} e {int(sizes[1])})')
        # o desenho atravessa a divisa com o quadro seguinte (o mesmo corpo nos dois lados)
        if i < n - 1:
            left = im[:, (i + 1) * fw - 1, 3] > 200
            right = im[:, (i + 1) * fw, 3] > 200
            if int((left & right).sum()) >= 4:
                notes.append(f'{slot}: CRUZA A DIVISA COM O PRÓXIMO')
    med = float(np.median([a for a in areas if a > 0] or [1]))
    for i, a in enumerate(areas):
        if a and (a < 0.4 * med or a > 2.2 * med):
            notes.append(f'{slots[i] if i < len(slots) else i}: TAMANHO ESTRANHO ({a / med:.2f}x)')
    if notes:
        bad += 1
        print(f'{name}: ' + '; '.join(notes))
print(f'-- {len(names)} folhas conferidas, {bad} com problema')
