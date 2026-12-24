# The person

A MakeHuman body (CC0 1.0, from the npm package `ara3d-data` 1.4.0; sources in its `assets/LICENSE.txt`). The dead skin, veins, wounds and normal maps are painted by our own code.

```
pip install numpy scipy pillow
npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz
export MH_ASSETS=$PWD/package/assets
python3 export.py outfit_male_casualsuit04 hair_short02   # person.bin, surf.pkl
python3 paint.py head & python3 paint.py hands & python3 paint.py body & wait   # out/*.webp
```

The remaining textures (shirt, eyes, teeth, tongue, lashes, brows, hair) are resized copies from the package. Everything ends up in `public/figure`.
