from PIL import Image, ImageDraw
import glob, os
files = ['hero_novice','hero_tank','hero_warrior','hero_assassin','hero_archer','hero_mage','hero_priest','hero_support',
         'enemy_goblin','enemy_wolf','enemy_boar','enemy_treant','enemy_slime','enemy_skeleton']
S = 6
cell = 32 * S
cols, rows = 7, 2
sheet = Image.new('RGBA', (cols * cell, rows * (cell + 16)), (24, 24, 32, 255))
d = ImageDraw.Draw(sheet)
for i, name in enumerate(files):
    p = f'assets/sprites/{name}.png'
    if not os.path.exists(p): continue
    im = Image.open(p).convert('RGBA')
    im = im.resize((cell, cell), Image.NEAREST)
    x = (i % cols) * cell
    y = (i // cols) * (cell + 16) + 16
    sheet.alpha_composite(im, (x, y))
    d.text((x + 6, y - 14), name, fill=(200, 210, 230, 255))
sheet.save('assets/sprites/_preview.png')
print('preview saved')
