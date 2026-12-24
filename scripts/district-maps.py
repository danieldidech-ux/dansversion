"""Build OGILGA's saved district maps from U.S. Census Bureau boundary files.

  python3 scripts/district-maps.py fetch SOURCE_DIR   # download and trim the Census files
  python3 scripts/district-maps.py build SOURCE_DIR   # write web/classic/district-maps/

The Illinois House and Senate lines are the 2021 redistricting plans, first used
in the 2022 election and in effect for the 103rd through 107th General
Assemblies. The Census Bureau publishes them (public domain) as its state
legislative district files. Counties, municipalities, neighboring states and
the main highways give each map its bearings. Everything is projected and
simplified here, so a member page only draws ready-made SVG paths.
"""
import os
import json, math, sys, urllib.request, zipfile, io
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely.geometry import box, Point, mapping
from shapely.ops import unary_union

IL = '17'
NEIGHBOR_STATES = {'17', '18', '19', '21', '26', '29', '55'}
YEARS = ['2024', '2023']
# Transverse Mercator centered on Illinois: true shapes and areas across the state.
PROJ = '+proj=tmerc +lat_0=36.6666667 +lon_0=-89.25 +k=1 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs'
OUT = Path(__file__).resolve().parent.parent / 'web' / 'classic' / 'district-maps'
MUNICIPAL = {'25', '43', '47'}  # city, town, village (CDPs are unincorporated)


def download(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'ogilga-district-maps'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def census_zip(kind_by_year, cache):
    for year in YEARS:
        url = kind_by_year(year)
        try:
            data = download(url)
        except Exception as e:  # try the previous vintage
            print('skip', url, e)
            continue
        path = cache / url.rsplit('/', 1)[1]
        path.write_bytes(data)
        print('got', url, len(data))
        return gpd.read_file('zip://' + str(path)), year
    raise SystemExit('No Census file found for ' + kind_by_year('YYYY'))


def fetch(src):
    src.mkdir(parents=True, exist_ok=True)
    cache = src / 'zips'
    cache.mkdir(exist_ok=True)
    genz = lambda name: (lambda y: f'https://www2.census.gov/geo/tiger/GENZ{y}/shp/cb_{y}_{name}_500k.zip')
    vintages = {}
    for chamber, code in [('House', 'sldl'), ('Senate', 'sldu')]:
        g, y = census_zip(genz(IL + '_' + code), cache)
        col = 'SLDLST' if code == 'sldl' else 'SLDUST'
        g = g[g[col].str.fullmatch(r'\d+')].copy()
        g['district'] = g[col].astype(int)
        g[['district', 'geometry']].to_crs(4326).to_file(src / f'{chamber}.geojson', driver='GeoJSON')
        vintages[chamber] = y
    places, y = census_zip(genz(IL + '_place'), cache)
    places = places[['PLACEFP', 'NAME', 'LSAD', 'geometry']]
    # 2020 Census population ranks the town labels; the map still works without it.
    pop = {}
    for url in ['https://api.census.gov/data/2020/dec/pl?get=P1_001N&for=place:*&in=state:17',
                'https://api.census.gov/data/2020/dec/dhc?get=P1_001N&for=place:*&in=state:17']:
        try:
            body = download(url)
            rows = json.loads(body)
            pop = {r[-1]: int(r[0]) for r in rows[1:]}
            break
        except Exception as e:
            print('population lookup failed', url, e, body[:200] if 'body' in dir() else '')
    if not pop:  # rank towns by land area instead
        print('no population; labels ranked by area')
    places['pop'] = places['PLACEFP'].map(pop).fillna(0).astype(int) if pop else (places.to_crs(PROJ).geometry.area / 1e4).round().astype(int)
    places.to_crs(4326).to_file(src / 'places.geojson', driver='GeoJSON')
    counties, _ = census_zip(lambda y: f'https://www2.census.gov/geo/tiger/GENZ{y}/shp/cb_{y}_us_county_500k.zip', cache)
    counties = counties[counties['STATEFP'].isin(NEIGHBOR_STATES)][['STATEFP', 'COUNTYFP', 'NAME', 'geometry']]
    counties.to_crs(4326).to_file(src / 'counties.geojson', driver='GeoJSON')
    # Townships (and the precincts that stand in for them in commission counties).
    cousub, _ = census_zip(genz(IL + '_cousub'), cache)
    keep = [c for c in ('NAME', 'NAMELSAD', 'LSAD', 'COUNTYFP') if c in cousub.columns]
    cousub = cousub[keep + ['geometry']]
    cousub = cousub[~cousub['NAME'].str.contains('not defined', case=False, na=True)]
    cousub.to_crs(4326).to_file(src / 'townships.geojson', driver='GeoJSON')
    states, _ = census_zip(lambda y: f'https://www2.census.gov/geo/tiger/GENZ{y}/shp/cb_{y}_us_state_500k.zip', cache)
    states = states[states['STATEFP'].isin(NEIGHBOR_STATES)][['STATEFP', 'STUSPS', 'NAME', 'geometry']]
    states.to_crs(4326).to_file(src / 'states.geojson', driver='GeoJSON')
    roads, _ = census_zip(lambda y: f'https://www2.census.gov/geo/tiger/TIGER{y}/PRISECROADS/tl_{y}_{IL}_prisecroads.zip', cache)
    # Interstates, U.S. highways and state routes. (County highways were tried and
    # dropped: on a district map they crowd out everything else.)
    roads = roads[roads['RTTYP'].isin(['I', 'U', 'S'])][['FULLNAME', 'RTTYP', 'geometry']]
    print('road segments by type:', roads['RTTYP'].value_counts().to_dict())
    roads.to_crs(4326).to_file(src / 'roads.geojson', driver='GeoJSON')
    # Chicago's 50 City Council wards (2023 map), from the City of Chicago's open data portal.
    # Optional: if the portal can't be reached, maps build without the ward layer.
    for url in ('https://data.cityofchicago.org/resource/p293-wvbd.geojson?$limit=100',
                'https://data.cityofchicago.org/api/v3/views/p293-wvbd/query.geojson?accessType=DOWNLOAD'):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'district-maps'}), timeout=120) as r:
                wards = gpd.read_file(io.BytesIO(r.read()))
            col = next(c for c in ('ward', 'ward_id', 'WARD') if c in wards.columns)
            wards['ward'] = wards[col].astype(float).astype(int)
            wards = wards[['ward', 'geometry']].set_crs(4326, allow_override=True)
            print('wards:', len(wards), 'from', url.split('?')[0])
            wards.to_file(src / 'wards.geojson', driver='GeoJSON')
            vintages['wards'] = 'City of Chicago wards (2023)'
            break
        except Exception as error:
            print('ward download failed:', url.split('?')[0], error)
    (src / 'vintage.json').write_text(json.dumps(vintages))
    for z in cache.iterdir():
        z.unlink()
    cache.rmdir()


class Frame:
    """Projected meters -> integer SVG units inside one map's context box."""

    def __init__(self, ctx, units=2400):
        self.x0, self.y0, x1, self.y1 = ctx.bounds
        self.s = units / max(x1 - self.x0, self.y1 - self.y0)

    def pt(self, x, y):
        return round((x - self.x0) * self.s), round((self.y1 - y) * self.s)

    def path(self, geom, closed=True):
        out = []

        def ring(coords):
            pts = []
            for x, y in coords:
                p = self.pt(x, y)
                if not pts or p != pts[-1]:
                    pts.append(p)
            if len(pts) < (3 if closed else 2):
                return
            # Relative moves keep the numbers short: about half the size of absolute ones.
            steps = ' '.join(f'{b[0]-a[0]} {b[1]-a[1]}' for a, b in zip(pts, pts[1:]))
            out.append(f'M{pts[0][0]} {pts[0][1]}l{steps}' + ('z' if closed else ''))

        def walk(g):
            if g.is_empty:
                return
            t = g.geom_type
            if t == 'Polygon':
                ring(g.exterior.coords)
                for i in g.interiors:
                    ring(i.coords)
            elif t == 'LineString':
                ring(g.coords)
            elif t == 'LinearRing':
                ring(g.coords)
            elif hasattr(g, 'geoms'):
                for part in g.geoms:
                    walk(part)

        walk(geom)
        return ''.join(out)

    def box(self, geom):
        x0, y0, x1, y1 = geom.bounds
        a, b = self.pt(x0, y1)
        c, d = self.pt(x1, y0)
        return [a, b, c - a, d - b]


def label_point(geom):
    """A point well inside the shape: the center of its largest piece if that falls inside."""
    if geom.geom_type.startswith('Multi'):
        geom = max(geom.geoms, key=lambda g: g.area)
    c = geom.centroid
    return c if geom.contains(c) else geom.representative_point()


def route_label(name):
    if not isinstance(name, str):
        return None
    name = name.replace('Interstate', 'I-').replace('I- ', 'I-').replace('US Hwy', 'US').strip()
    for old in ('State Rte ', 'State Hwy ', 'State Route ', 'IL Hwy ', 'IL- '):
        if name.startswith(old):
            num = name[len(old):].split()[0]
            return 'IL ' + num if num[:1].isdigit() else None
    for prefix in ('I-', 'US '):
        if name.startswith(prefix):
            num = name[len(prefix):].split()[0].strip('-')
            if num.isdigit():
                return ('I-' if prefix == 'I-' else 'US ') + num
    return None


def township_name(row):
    name, full = row.get('NAME') or '', row.get('NAMELSAD') or ''
    if full.lower().endswith(' township'):
        return name + ' Township'
    return full or name


def real_overlap(inside, share):
    """At least 1% of the district, or a smaller piece that is solid ground rather than a thin
    sliver where two generalized lines disagree: it keeps 0.1 km2 after trimming 100 m off every edge."""
    return share >= 0.01 or (not inside.is_empty and inside.buffer(-100).area >= 100_000)


def coverage(g, layer, label):
    """Each area of a layer the district covers, largest share first."""
    out = []
    for _, c in layer.iloc[layer.sindex.query(g)].iterrows():
        piece = g.intersection(c.geometry)
        inter = piece.area
        share = inter / g.area
        if real_overlap(piece, share):
            out.append({'name': c[label], 'share': round(share, 4),
                        'whole': c.geometry.area > 0 and inter / c.geometry.area > 0.95})
    out.sort(key=lambda c: -c['share'])
    return out


def ordinal(n):
    return str(n) + ('th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th'))


def build(src):
    OUT.mkdir(parents=True, exist_ok=True)
    rd = lambda name: gpd.read_file(src / name).to_crs(PROJ)
    layers = {c: rd(f'{c}.geojson') for c in ('House', 'Senate')}
    places, counties, states, roads = rd('places.geojson'), rd('counties.geojson'), rd('states.geojson'), rd('roads.geojson')
    townships = rd('townships.geojson')
    townships['label'] = [township_name(r) for _, r in townships.iterrows()]
    wards = rd('wards.geojson') if (src / 'wards.geojson').exists() else None
    vintage = json.loads((src / 'vintage.json').read_text())
    il = states[states['STATEFP'] == IL].geometry.iloc[0]
    il_counties = counties[counties['STATEFP'] == IL].copy()
    munis = places[places['LSAD'].isin(MUNICIPAL)].copy()
    munis['area'] = munis.geometry.area
    roads['label'] = roads['FULLNAME'].map(route_label)
    labeled = roads[roads['label'].map(lambda v: isinstance(v, str))]
    print('labeled road segments by type:', labeled['RTTYP'].value_counts().to_dict())

    for chamber, layer in layers.items():
        layer = layer.dissolve('district').reset_index()
        expected = 118 if chamber == 'House' else 59
        if sorted(layer['district']) != list(range(1, expected + 1)):
            raise SystemExit(f'{chamber}: expected districts 1-{expected}, found {len(layer)}')
        layers[chamber] = layer

    # Each Senate district is exactly two House districts (Ill. Const. art. IV, sec. 2(b)).
    house = layers['House'].set_index('district').geometry
    senate = layers['Senate'].set_index('district').geometry
    for n, g in senate.items():
        pair = unary_union([house[2 * n - 1], house[2 * n]])
        mismatch = g.symmetric_difference(pair).area / g.area
        if mismatch > 0.002:
            raise SystemExit(f'Senate {n} differs from House {2*n-1}+{2*n} by {mismatch:.2%}')

    # State overview shared by every page: Illinois and each district at small scale.
    state_frame = Frame(il.envelope, 300)
    overview = {'box': [0, 0, *[round(v) for v in state_frame.pt(il.bounds[2], il.bounds[1])]],
                'illinois': state_frame.path(il.simplify(1500))}
    written = 0
    for chamber, layer in layers.items():
        geoms = layer.set_index('district').geometry
        sindex = layer.sindex
        for n, g in geoms.items():
            x0, y0, x1, y1 = g.bounds
            size = max(x1 - x0, y1 - y0)
            view = box(x0, y0, x1, y1).buffer(size * 0.06, join_style=2)
            ctx = box(x0, y0, x1, y1).buffer(size * 0.5, join_style=2)
            f = Frame(ctx)
            tol = size / 900
            simp = lambda geom, t=tol: geom.simplify(t, preserve_topology=True)
            clip = lambda geom: geom.intersection(ctx)

            # Neighboring districts share a real border, not just a corner.
            near = layer.iloc[sindex.query(ctx)]
            neighbors, adjacent = [], []
            border = g.boundary
            for _, row in near.iterrows():
                m = int(row['district'])
                if m == n:
                    continue
                shared = border.intersection(row.geometry.buffer(size * 0.002)).length
                part = clip(row.geometry)
                if part.is_empty:
                    continue
                visible = part.intersection(view)
                lp = label_point(visible if not visible.is_empty and visible.area > part.area * 0.15 else part)
                touching = shared > border.length * 0.01
                neighbors.append({'n': m, 'd': f.path(simp(part, tol * 1.6)), 'at': f.pt(lp.x, lp.y), 'adjacent': touching})
                if touching:
                    adjacent.append(m)

            # Counties the district covers, largest share first.
            cover = []
            for _, c in il_counties.iloc[il_counties.sindex.query(g)].iterrows():
                inter = g.intersection(c.geometry).area
                share = inter / g.area
                if share >= 0.0005:
                    cover.append({'name': c['NAME'], 'share': round(share, 4),
                                  'whole': c.geometry.area > 0 and inter / c.geometry.area > 0.98})
            cover.sort(key=lambda c: -c['share'])
            county_lines = unary_union([clip(c.boundary) for c in counties.iloc[counties.sindex.query(ctx)].geometry])
            # Leave out the Lake Michigan shoreline: it is a county edge, but the water already shows it.
            shore = unary_union([clip(s) for s in states.iloc[states.sindex.query(ctx)].geometry]).boundary
            county_lines = county_lines.difference(shore.buffer(size * 0.004))
            near_twp = townships.iloc[townships.sindex.query(ctx)]
            township_lines = unary_union([clip(t.boundary.simplify(tol)) for t in near_twp.geometry]).difference(county_lines.buffer(size * 0.002)).difference(shore.buffer(size * 0.004))
            # The district's own townships come first; every label sits at the center of the whole
            # township, or at the center of the part the map shows when that center is off the map.
            def twp_point(geom):
                lp = label_point(geom)
                return lp if view.contains(lp) else label_point(geom.intersection(view))
            own_twp, other_twp = [], []
            for _, t in near_twp.iterrows():
                inside = g.intersection(t.geometry)
                if not inside.is_empty and real_overlap(inside, inside.area / g.area):
                    lp = twp_point(t.geometry)
                    own_twp.append({'name': t['label'], 'at': f.pt(lp.x, lp.y), 'in': True, 'area': inside.area})
                    continue
                part = t.geometry.intersection(view)
                if part.is_empty or part.area < view.area * 0.012:
                    continue
                lp = twp_point(t.geometry)
                other_twp.append({'name': t['label'], 'at': f.pt(lp.x, lp.y), 'area': part.area})
            township_labels = sorted(own_twp, key=lambda t: -t['area']) + sorted(other_twp, key=lambda t: -t['area'])
            for t in township_labels:
                t.pop('area')
            if os.environ.get('DEBUG_DISTRICT') == f'{chamber}-{n}':
                for _, t in near_twp.iterrows():
                    piece = g.intersection(t.geometry)
                    if piece.area > 0:
                        print(f'{chamber} {n} township {t["label"]}: {piece.area / g.area:.5f} of district, '
                              f'{piece.area / 1e6:.3f} km2, {piece.buffer(-100).area / 1e6:.3f} km2 after trimming')
            # Chicago wards, only for districts that take in part of the city.
            ward_out = {}
            if wards is not None:
                near_w = wards.iloc[wards.sindex.query(ctx)]
                own_w, other_w, cover_w = [], [], []
                for _, w in near_w.iterrows():
                    inside = g.intersection(w.geometry)
                    share = inside.area / g.area if not inside.is_empty else 0
                    if share and real_overlap(inside, share):
                        lp = label_point(inside)
                        own_w.append({'name': f'Ward {w.ward}', 'at': f.pt(lp.x, lp.y), 'in': True, 'area': inside.area})
                        cover_w.append({'ward': int(w.ward), 'share': round(share, 4),
                                        'whole': inside.area / w.geometry.area > 0.95})
                        continue
                    part = w.geometry.intersection(view)
                    if not part.is_empty and part.area >= view.area * 0.004:
                        lp = label_point(part)
                        other_w.append({'name': f'Ward {w.ward}', 'at': f.pt(lp.x, lp.y), 'area': part.area})
                if cover_w:
                    ward_lines = unary_union([clip(w.boundary.simplify(tol)) for w in near_w.geometry]).difference(shore.buffer(size * 0.004))
                    labels_w = sorted(own_w, key=lambda t: -t['area']) + sorted(other_w, key=lambda t: -t['area'])
                    for t in labels_w:
                        t.pop('area')
                    ward_out = {'wards': sorted(cover_w, key=lambda w: -w['share']),
                                'ward_lines': f.path(ward_lines.simplify(tol * 2), closed=False), 'ward_labels': labels_w}
            # Each municipality as its own shape, so two towns that touch still show their shared border.
            muni_shapes = []
            for _, p in munis.iloc[munis.sindex.query(ctx)].iterrows():
                m = simp(clip(p.geometry), tol * 2)
                if not m.is_empty and m.area > (size / 400) ** 2:
                    muni_shapes.append({'name': p['NAME'], 'd': f.path(m)})
            muni_shapes.sort(key=lambda m: m['name'])
            county_labels = []
            for _, c in counties.iloc[counties.sindex.query(ctx)].iterrows():
                part = c.geometry.intersection(view)
                if part.is_empty or part.area < view.area * 0.04:
                    continue
                lp = label_point(part)
                county_labels.append({'name': c['NAME'] + (' Co.' if c['STATEFP'] == IL else ''), 'at': f.pt(lp.x, lp.y)})

            # Municipalities: those inside the district, then larger towns nearby for bearings.
            towns = []
            for _, p in munis.iloc[munis.sindex.query(ctx)].iterrows():
                inside = p.geometry.intersection(g)
                share = inside.area / p['area'] if p['area'] else 0
                within = share >= 0.02 and inside.area > 20000
                shown = (inside if within else p.geometry.intersection(view))
                if shown.is_empty:
                    continue
                lp = label_point(shown)
                towns.append({'name': p['NAME'], 'pop': int(p['pop']), 'in': within,
                              'part': within and share < 0.95, 'at': f.pt(lp.x, lp.y)})
            towns.sort(key=lambda t: (not t['in'], -t['pop'], t['name']))
            towns = [t for t in towns if t['in']] + [t for t in towns if not t['in']][:25]

            highway = []
            for _, r in roads.iloc[roads.sindex.query(ctx)].iterrows():
                if not isinstance(r['label'], str):
                    continue
                part = clip(r.geometry)
                if part.is_empty:
                    continue
                highway.append((r['label'], r['RTTYP'], part))
            road_out = []
            for label in sorted({h[0] for h in highway}):
                geom = unary_union([h[2] for h in highway if h[0] == label]).simplify(tol * 2.5)
                kind = next(h[1] for h in highway if h[0] == label)
                inside = geom.intersection(view)
                anchor = (inside if not inside.is_empty else geom)
                lp = anchor.interpolate(0.5, normalized=True) if anchor.geom_type == 'LineString' else label_point(anchor.buffer(1)) if anchor.geom_type != 'MultiLineString' else max(anchor.geoms, key=lambda l: l.length).interpolate(0.5, normalized=True)
                road_out.append({'name': label, 'kind': {'I': 'federal', 'U': 'federal', 'S': 'state'}[kind], 'interstate': kind == 'I', 'd': f.path(geom, closed=False), 'at': f.pt(lp.x, lp.y)})

            land = [{'name': s['STUSPS'], 'd': f.path(simp(clip(s.geometry), tol * 2)), 'il': s['STATEFP'] == IL}
                    for _, s in states.iloc[states.sindex.query(ctx)].iterrows() if not clip(s.geometry).is_empty]

            out = {
                'chamber': chamber, 'district': n,
                'title': f'{ordinal(n)} {"Representative" if chamber == "House" else "Legislative"} District',
                'box': f.box(view), 'extent': f.box(ctx),
                'district_path': f.path(simp(g)),
                'land': land, 'neighbors': neighbors, 'adjacent': sorted(adjacent),
                'townships': coverage(g, townships, 'label'),
                'township_lines': f.path(township_lines.simplify(tol * 3), closed=False), 'township_labels': township_labels,
                'municipal': muni_shapes,
                'counties': cover, 'county_lines': f.path(county_lines.simplify(tol * 3), closed=False), 'county_labels': county_labels,
                'towns': towns,
                'overview': state_frame.path(g.simplify(800)),
                'area_sq_mi': round(g.area / 2589988.11, 1),
                'source': {'plan': '2021 Illinois redistricting plan (first used in the 2022 election)',
                           'data': f'U.S. Census Bureau {vintage[chamber]} cartographic boundary files'},
            }
            out.update(ward_out)
            if chamber == 'Senate':
                # The line between the two House districts: one district's edge inside the Senate district.
                inner = house[2 * n - 1].boundary.intersection(g.buffer(-max(30, size * 0.002)))
                out['house_districts'] = [2 * n - 1, 2 * n]
                out['house_line'] = f.path(inner.simplify(tol), closed=False)
                out['house_labels'] = [{'n': h, 'at': f.pt(*(lambda p: (p.x, p.y))(label_point(house[h])))} for h in (2 * n - 1, 2 * n)]
            else:
                out['senate_district'] = (n + 1) // 2
            (OUT / f'{chamber}-{n}.json').write_text(json.dumps(out, separators=(',', ':')))
            # Roads load only when the reader turns on a road toggle.
            (OUT / f'{chamber}-{n}-roads.json').write_text(json.dumps({'roads': road_out}, separators=(',', ':')))
            written += 1
    (OUT / 'overview.json').write_text(json.dumps(overview, separators=(',', ':')))
    print('wrote', written, 'district maps to', OUT)


def preview(src, chamber='House', district='59', out='/tmp/district-preview.geojson'):
    """One district in longitude/latitude, for the street-map comparison screenshot."""
    g = gpd.read_file(src / f'{chamber}.geojson')
    g[g['district'] == int(district)].to_file(out, driver='GeoJSON')


if __name__ == '__main__':
    mode, src = sys.argv[1], Path(sys.argv[2])
    {'fetch': fetch, 'build': build, 'preview': preview}[mode](src, *sys.argv[3:])
