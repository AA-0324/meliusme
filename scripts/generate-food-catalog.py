"""Reproduce the local USDA SR Legacy catalog without inventing nutrition values.
Source: https://fdc.nal.usda.gov/download-datasets/ (April 2018 SR Legacy).
Downloads and reads only named CSV members; never extracts archive paths.
"""
import csv
import io
import json
import zipfile
from pathlib import Path
from urllib.request import urlretrieve

URL = 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip'
archive = Path('/tmp/melius-usda-sr.zip')
if not archive.exists():
    urlretrieve(URL, archive)
with zipfile.ZipFile(archive) as z:
    def rows(name):
        member = next(n for n in z.namelist() if n.endswith('/' + name))
        return csv.DictReader(io.TextIOWrapper(z.open(member), encoding='utf-8-sig'))
    foods = {r['fdc_id']: r['description'] for r in rows('food.csv')}
    nutrition = {}
    wanted = {'1008': 'calories', '1003': 'protein', '1079': 'fiber', '2000': 'sugar'}
    for r in rows('food_nutrient.csv'):
        if r['nutrient_id'] in wanted and r['amount']:
            nutrition.setdefault(r['fdc_id'], {})[wanted[r['nutrient_id']]] = float(r['amount'])
    portions = {}
    for r in rows('food_portion.csv'):
        if r['fdc_id'] not in portions and r['gram_weight'] and float(r['gram_weight']) > 0:
            portions[r['fdc_id']] = (float(r['gram_weight']), f"{r['amount']} {r['modifier'] or r['portion_description'] or 'serving'}")
    output = []
    for id, name in foods.items():
        n = nutrition.get(id, {})
        if 'calories' not in n:
            continue
        grams, label = portions.get(id, (None, None))
        output.append([id, name, n['calories'], n.get('protein'), n.get('fiber'), n.get('sugar'), grams, label])
    destination = Path(__file__).resolve().parent.parent / 'src/data/usda-foods.json'
    destination.parent.mkdir(exist_ok=True)
    destination.write_text(json.dumps(output, separators=(',', ':'), ensure_ascii=False))
    print(f'Wrote {len(output)} USDA food records; {destination.stat().st_size} bytes')
