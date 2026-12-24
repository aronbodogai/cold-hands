# The person

A MakeHuman body (CC0 1.0, from the npm package `ara3d-data` 1.4.0; sources in its `assets/LICENSE.txt`). The dead skin, veins, wounds and normal maps are painted by our own code.

```
pip install numpy scipy pillow
npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz
export MH_ASSETS=$PWD/package/assets
# For each person: export (person.bin, surf.pkl), then paint (out/*.webp), then copy into public/figure/f or m.
SEX=female python3 export.py outfit_female_casualsuit02 hair_long01
SEX=male python3 export.py outfit_male_casualsuit04 hair_culturalibre_hair_02
SEX=... python3 paint.py head   # also: hands, body
```

The remaining textures (shirt, eyes, teeth, tongue, lashes, brows, hair) are resized copies from the package. Each person has a folder in `public/figure`; teeth, tongue, lashes and brows are shared.
