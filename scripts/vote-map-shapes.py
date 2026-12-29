#!/usr/bin/env python3
"""Statewide district shapes for the vote maps on bill Votes pages.

Writes web/classic/district-maps/state-House.json and state-Senate.json: every district of the
2021 plan as a ready-made SVG path, all in one frame. Borders are simplified together, so
neighboring districts still meet exactly. The Census Bureau files and the projection are the
same ones scripts/district-maps.py uses for the member-page maps.

  python scripts/vote-map-shapes.py /tmp/census-files
"""
import importlib.util
import json
import sys
from pathlib import Path

import shapely
from shapely.geometry import Point

spec = importlib.util.spec_from_file_location('district_maps', Path(__file__).with_name('district-maps.py'))
maps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maps)
import geopandas as gpd  # noqa: E402  (district-maps.py explains the versions)

METERS = 45      # one map unit on the ground
DETAIL = 150     # borders lose bends smaller than about this many meters
# Views that open closer in, as west, south, east, north.
AREAS = {'metro': (-88.42, 41.42, -87.50, 42.50), 'city': (-87.95, 41.635, -87.51, 42.08)}


def main(cache):
    cache.mkdir(parents=True, exist_ok=True)
    frame = None
    for chamber, code, col, expected in (('House', 'sldl', 'SLDLST', 118), ('Senate', 'sldu', 'SLDUST', 59)):
        layer, year = maps.census_zip(lambda y: f'https://www2.census.gov/geo/tiger/GENZ{y}/shp/cb_{y}_{maps.IL}_{code}_500k.zip', cache)
        layer = layer[layer[col].str.fullmatch(r'\d+')].copy()
        layer['district'] = layer[col].astype(int)
        layer = layer.to_crs(maps.PROJ).dissolve('district').reset_index().sort_values('district')
        if list(layer['district']) != list(range(1, expected + 1)):
            raise SystemExit(f'{chamber}: expected districts 1-{expected}, found {len(layer)}')
        shapes = layer.geometry.values
        if not shapely.coverage_is_valid(shapes):
            print(chamber, 'borders do not all match exactly; simplifying anyway')
        simple = shapely.coverage_simplify(shapes, DETAIL)
        if frame is None:
            state = shapely.union_all(shapes).envelope
            frame = maps.Frame(state, max(state.bounds[2] - state.bounds[0], state.bounds[3] - state.bounds[1]) / METERS)
        districts = []
        for n, full, g in zip(layer['district'], shapes, simple):
            change = full.symmetric_difference(g).area / full.area
            if g.is_empty or change > 0.06:
                raise SystemExit(f'{chamber} {n}: simplified shape is off by {change:.1%}')
            big = max(g.geoms, key=lambda p: p.area) if g.geom_type == 'MultiPolygon' else g
            # The middle of the largest circle that fits, where the district's number goes.
            c = shapely.maximum_inscribed_circle(big, tolerance=METERS)
            districts.append({'n': int(n), 'd': frame.path(g), 'at': frame.pt(*c.coords[0]), 'r': round(c.length * frame.s)})
            if not full.contains(Point(c.coords[0])):
                raise SystemExit(f'{chamber} {n}: number falls outside the district')
        views = {'state': [0, 0, *frame.pt(state.bounds[2], state.bounds[1])]}
        for name, box in AREAS.items():
            corners = gpd.GeoSeries(gpd.points_from_xy([box[0], box[2]], [box[1], box[3]]), crs=4326).to_crs(maps.PROJ)
            (x0, y0), (x1, y1) = (corners.iloc[0].coords[0], corners.iloc[1].coords[0])
            a, b = frame.pt(x0, y1), frame.pt(x1, y0)
            views[name] = [a[0], a[1], b[0] - a[0], b[1] - a[1]]
        out = {'chamber': chamber, 'views': views, 'districts': districts,
               'source': f'2021 Illinois redistricting plan, U.S. Census Bureau {year} cartographic boundary files'}
        path = maps.OUT / f'state-{chamber}.json'
        path.write_text(json.dumps(out, separators=(',', ':')))
        print(path.name, path.stat().st_size, 'bytes')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
