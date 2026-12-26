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
import json, math, re, sys, urllib.request, zipfile, io
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely
import pandas as pd
from shapely.geometry import box, Point, mapping
from shapely.ops import unary_union

IL = '17'
NEIGHBOR_STATES = {'17', '18', '19', '21', '26', '29', '55'}
YEARS = ['2024', '2023']
# School district files: each year's TIGER/Line holds the boundaries of the school year ending then
# (2025 = the 2024-25 school year).
SCHOOL_YEARS = ['2026', '2025', '2024']
# Transverse Mercator centered on Illinois: true shapes and areas across the state.
PROJ = '+proj=tmerc +lat_0=36.6666667 +lon_0=-89.25 +k=1 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs'
OUT = Path(__file__).resolve().parent.parent / 'web' / 'classic' / 'district-maps'
MUNICIPAL = {'25', '43', '47'}  # city, town, village (CDPs are unincorporated)


def download(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'ogilga-district-maps'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def census_zip(kind_by_year, cache, years=None):
    for year in years or YEARS:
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
    # School districts from the Census Bureau's School District Review Program: unit (K-12),
    # elementary and secondary (high school). Newest vintage first.
    parts = []
    for code, kind in (('unsd', 'unit'), ('elsd', 'elementary'), ('scsd', 'secondary')):
        g, y = census_zip(genz(IL + '_' + code), cache, SCHOOL_YEARS)
        g = g[~g['NAME'].str.contains('not defined', case=False, na=True)]
        parts.append(gpd.GeoDataFrame({'geoid': g['GEOID'].values, 'name': g['NAME'].values, 'kind': kind},
                                      geometry=g.geometry.values, crs=g.crs).to_crs(4326))
        vintages['schools'] = y
        print('school districts', kind, len(g), y)
    pd.concat(parts, ignore_index=True).to_file(src / 'schools.geojson', driver='GeoJSON')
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
    vintages['blocks'] = fetch_blocks(src, cache, counties, vintages['schools'])
    (src / 'vintage.json').write_text(json.dumps(vintages))
    for z in cache.iterdir():
        z.unlink()
    cache.rmdir()


def cousub_kind(namelsad):
    """Census county subdivisions in Illinois are townships, except in the 17 commission counties,
    where the Census uses election precincts as stand-ins, and a few cities that stand alone."""
    low = (namelsad or '').lower()
    if low.endswith(' township'):
        return 'township'
    if low.endswith(' precinct') or low.startswith('precinct '):
        return 'precinct'
    return 'other'


# Township governments whose Census county subdivision carries the coterminous municipality's name.
COTERMINOUS_TOWNSHIPS = {'Oak Park village': 'Oak Park Township', 'Cicero town': 'Cicero Township',
                         'Berwyn city': 'Berwyn Township', 'Peoria city': 'City of Peoria Township'}


# Townships that shared their borders with a city or village and were later dissolved, the city
# or village taking over their duties. The Census still keeps each as a county subdivision under
# the municipality's name, so their residents are counted here as the township.
FORMER_TOWNSHIPS = {'Evanston city': ('Evanston Township', 2014), 'Belleville city': ('Belleville Township', 2017),
                    'Godfrey village': ('Godfrey Township', 2019), 'West Peoria city': ('West Peoria Township', 2021)}


def township_label(namelsad, name):
    if namelsad in COTERMINOUS_TOWNSHIPS:
        return COTERMINOUS_TOWNSHIPS[namelsad], 'township'
    if namelsad in FORMER_TOWNSHIPS:
        return FORMER_TOWNSHIPS[namelsad][0], 'township'
    kind = cousub_kind(namelsad)
    return (name + ' Township' if kind == 'township' else namelsad or name), kind


def fetch_blocks(src, cache, counties, school_year):
    """Every 2020 Census block with its population, placed by its internal point into the
    full-resolution district, municipality and township lines. The 2021 districts were drawn
    from these blocks, so the counts are exact rather than estimated from generalized shapes."""
    tiger = lambda kind, layer: (lambda y: f'https://www2.census.gov/geo/tiger/TIGER{y}/{kind}/tl_{y}_{IL}_{layer}.zip')
    url = f'https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_{IL}_tabblock20.zip'
    path = cache / url.rsplit('/', 1)[1]
    path.write_bytes(download(url))
    print('got', url, path.stat().st_size)
    cols = ['GEOID20', 'POP20', 'ALAND20', 'AWATER20', 'INTPTLAT20', 'INTPTLON20']
    b = gpd.read_file('zip://' + str(path), columns=cols, ignore_geometry=True)
    path.unlink()
    pts = gpd.GeoDataFrame(b[['GEOID20', 'POP20', 'ALAND20', 'AWATER20']].copy(), crs=4269,
                           geometry=gpd.points_from_xy(b['INTPTLON20'].astype(float), b['INTPTLAT20'].astype(float)))
    out = pd.DataFrame({'geoid': pts['GEOID20'], 'pop': pts['POP20'].astype(int),
                        'aland': pts['ALAND20'].astype(int), 'awater': pts['AWATER20'].astype(int),
                        'lon': b['INTPTLON20'].astype(float).round(6), 'lat': b['INTPTLAT20'].astype(float).round(6)})

    def assign(layer, fields):
        joined = gpd.sjoin(pts[['geometry']], layer.to_crs(4269)[fields + ['geometry']], how='left', predicate='within')
        joined = joined[~joined.index.duplicated(keep='first')]
        return joined[fields]

    districts = {}
    for chamber, kind, layer, col in [('house', 'SLDL', 'sldl', 'SLDLST'), ('senate', 'SLDU', 'sldu', 'SLDUST')]:
        g, y = census_zip(tiger(kind, layer), cache)
        g = g[g[col].str.fullmatch(r'\d+')]
        out[chamber] = assign(g, [col])[col].fillna('0').astype(int)
        districts[chamber] = gpd.GeoDataFrame({'district': g[col].astype(int).values}, geometry=g.geometry.values, crs=g.crs).to_crs(PROJ)
    places, year = census_zip(tiger('PLACE', 'place'), cache)
    places = places[places['LSAD'].isin(MUNICIPAL)]
    got = assign(places, ['PLACEFP', 'NAME'])
    out['place'] = got['PLACEFP'].fillna('')
    out['place_name'] = got['NAME'].fillna('')
    cousub, _ = census_zip(tiger('COUSUB', 'cousub'), cache)
    labels = [township_label(r['NAMELSAD'], r['NAME']) for _, r in cousub.iterrows()]
    cousub['label'] = [l for l, _ in labels]
    cousub['kind'] = [k for _, k in labels]
    got = assign(cousub, ['label', 'kind'])
    out['cousub'] = got['label'].fillna('')
    out['cousub_kind'] = got['kind'].fillna('')
    for code in ('unsd', 'elsd', 'scsd'):
        # Same vintage as the drawn lines, so every block's district matches a shape on the map.
        g, _ = census_zip(tiger(code.upper(), code), cache, [school_year])
        g = g[~g['NAME'].str.contains('not defined', case=False, na=True)]
        out[code] = assign(g, ['GEOID'])['GEOID'].fillna('')
    il = counties[counties['STATEFP'] == IL].set_index('COUNTYFP')['NAME']
    # Land shared by each district and each municipality or township, from the full-resolution
    # lines as they stand today. A town with no residents in a district is listed only when it has
    # real ground there, not a sliver where a town line moved after the 2020 blocks were drawn.
    rows = []
    pl = gpd.GeoDataFrame({'key': places['PLACEFP'].values}, geometry=places.geometry.values, crs=places.crs).to_crs(PROJ)
    tw = cousub[cousub['kind'] == 'township']
    tw = gpd.GeoDataFrame({'key': (tw['label'] + '|' + tw['COUNTYFP'].map(il).fillna('')).values}, geometry=tw.geometry.values, crs=tw.crs).to_crs(PROJ)
    for chamber, dg in districts.items():
        for kind, layer in (('place', pl), ('township', tw)):
            for _, d in dg.iterrows():
                for _, r in layer.iloc[layer.sindex.query(d.geometry)].iterrows():
                    a = d.geometry.intersection(r.geometry).area
                    if a > 0:
                        rows.append({'chamber': chamber, 'district': int(d['district']), 'kind': kind, 'key': r['key'], 'm2': round(a)})
    pd.DataFrame(rows).to_csv(src / 'overlaps.csv', index=False)
    out['county'] = out['geoid'].str[2:5].map(il).fillna('')
    out.drop(columns='geoid').to_csv(src / 'blocks.csv', index=False)
    kinds = cousub.groupby('kind')['NAMELSAD'].apply(lambda v: sorted(v)[:60] if v.name == 'other' else len(v)).to_dict()
    (src / 'cousub-kinds.json').write_text(json.dumps(kinds, default=str))
    print('blocks:', len(out), 'people:', int(out['pop'].sum()), 'unassigned people:', int(out.loc[out['house'] == 0, 'pop'].sum()))
    return f'2020 Census blocks and {year} TIGER/Line boundaries'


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
    return township_label(row.get('NAMELSAD') or '', row.get('NAME') or '')[0]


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


SCHOOL_TYPES = ['Community Consolidated School District', 'Consolidated Community School District',
                'Community Unit School District', 'Consolidated Unit School District', 'Unit School District',
                'Community High School District', 'Township High School District', 'Consolidated High School District',
                'High School District', 'Consolidated School District', 'Community School District',
                'Elementary School District', 'Public School District', 'School District']


SCHOOL_NUMBERS = {'Aptakisic-Tripp Community Consolidated School District': 'Aptakisic-Tripp Community Consolidated School District 102'}


def school_name(name):
    """The Census writes a half-numbered district as "-5" (Skokie School District 73-5 is 73½), and
    leaves a few numbers off; those come back from the Illinois State Board of Education's directory."""
    name = SCHOOL_NUMBERS.get(name, name)
    return re.sub(r'(\d)-5\b', '\\1½', name)


def school_label(name):
    """The short name a map label uses: the district's own name and number, as people say it
    ("Lake Zurich 95"), or "District 15" when the name is only its type and number."""
    if 'City of Chicago' in name or 'Chicago Public School' in name:
        return 'Chicago Public Schools'
    short = school_name(name)
    for t in SCHOOL_TYPES:
        if t in short:
            short = short.replace(t, '')
            break
    short = ' '.join(short.replace(' No.', '').split())
    if short[:1].isdigit():
        return 'District ' + short
    return short or name


def ordinal(n):
    return str(n) + ('th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th'))


def build(src):
    OUT.mkdir(parents=True, exist_ok=True)
    rd = lambda name: gpd.read_file(src / name).to_crs(PROJ)
    layers = {c: rd(f'{c}.geojson') for c in ('House', 'Senate')}
    places, counties, states, roads = rd('places.geojson'), rd('counties.geojson'), rd('states.geojson'), rd('roads.geojson')
    townships = rd('townships.geojson')
    townships['label'] = [township_name(r) for _, r in townships.iterrows()]
    townships['kind'] = [township_label(r.get('NAMELSAD') or '', r.get('NAME') or '')[1] for _, r in townships.iterrows()]
    # Only townships are drawn and listed (former coterminous ones included). Commission counties
    # have none, so the Census election-precinct stand-ins there are left out, and so is Chicago.
    townships = townships[townships['kind'] == 'township'].reset_index(drop=True)
    county_names = dict(zip(counties.loc[counties['STATEFP'] == IL, 'COUNTYFP'], counties.loc[counties['STATEFP'] == IL, 'NAME']))
    townships['key'] = townships['label'] + '|' + townships['COUNTYFP'].map(county_names).fillna('')
    wards = rd('wards.geojson') if (src / 'wards.geojson').exists() else None
    blocks = pd.read_csv(src / 'blocks.csv', keep_default_na=False,
                         dtype={'place': str, 'place_name': str, 'cousub': str, 'cousub_kind': str, 'county': str,
                                'unsd': str, 'elsd': str, 'scsd': str})
    # School districts. Every address is in one high school district or one unit (K-12) district,
    # and in one elementary district or one unit district. Each of those two sets covers the state
    # with no overlaps, so the map shows one set at a time and each set's table adds up.
    schools = rd('schools.geojson')
    schools['name'] = schools['name'].map(school_name)
    school_names = dict(zip(schools['geoid'], schools['name']))
    unit_ids = set(schools.loc[schools['kind'] == 'unit', 'geoid'])
    blocks['high'] = blocks['scsd'].where(blocks['scsd'].ne(''), blocks['unsd'])
    blocks['elem'] = blocks['elsd'].where(blocks['elsd'].ne(''), blocks['unsd'])
    if wards is not None:
        pts = gpd.GeoDataFrame(geometry=gpd.points_from_xy(blocks['lon'], blocks['lat']), crs=4269).to_crs(PROJ)
        hit = gpd.sjoin(pts, wards[['ward', 'geometry']], how='left', predicate='within')
        hit = hit[~hit.index.duplicated(keep='first')]
        blocks['ward'] = hit['ward'].fillna(0).astype(int).values
    else:
        blocks['ward'] = 0
    # Many townships share a name (there are dozens of Union Townships), so each is keyed by its county too.
    blocks['township'] = (blocks['cousub'] + '|' + blocks['county']).where(blocks['cousub_kind'] == 'township', '')
    place_names = dict(zip(blocks['place'], blocks['place_name']))
    totals = {key: blocks[blocks[key].astype(str).ne('') & blocks[key].astype(str).ne('0')].groupby(key)[['pop', 'aland']].sum()
              for key in ('county', 'township', 'place', 'ward', 'high', 'elem')}
    place_pop = totals['place']['pop'].to_dict()
    ov = pd.read_csv(src / 'overlaps.csv', keep_default_na=False, dtype={'key': str})
    overlap = {(r.chamber, r.district, r.kind, r.key): r.m2 for r in ov.itertuples()}
    vintage = json.loads((src / 'vintage.json').read_text())
    il = states[states['STATEFP'] == IL].geometry.iloc[0]
    il_counties = counties[counties['STATEFP'] == IL].copy()
    munis = places[places['LSAD'].isin(MUNICIPAL)].copy()
    munis['area'] = munis.geometry.area
    # Label ranking: 2020 Census population inside today's town limits, counted from the blocks.
    munis['pop'] = munis['PLACEFP'].map(place_pop).fillna(0).astype(int)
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

    def tally(sub, key, district_pop, district_land, chamber_key=None, n_key=None):
        """People and land of each area in one district, from the blocks. An area is listed when any
        of its blocks lies in the district; 'whole' means every block of it does."""
        sub = sub[sub[key].astype(str).ne('') & sub[key].astype(str).ne('0')]
        rows = []
        for name, r in sub.groupby(key)[['pop', 'aland']].sum().iterrows():
            if r['pop'] <= 0 and r['aland'] <= 0:
                continue
            # Towns and townships: residents and at least half a hectare of shared land, or with no
            # residents, a quarter of a square kilometer (about 60 acres) of shared land.
            # Every township with residents in the district stays, so the township table adds up.
            if key in ('place', 'township'):
                m2 = overlap.get((chamber_key, n_key, key, name), 0)
                if not ((r['pop'] > 0 and (m2 >= 5_000 or key == 'township')) or m2 >= 250_000):
                    continue
            elif key in ('ward', 'county', 'high', 'elem') and r['pop'] <= 0 and r['aland'] < 250_000:
                continue
            t = totals[key].loc[name]
            label = {'ward': lambda v: int(v), 'place': lambda v: place_names.get(v, v), 'township': lambda v: v.split('|')[0],
                     'high': lambda v: school_names.get(v, v), 'elem': lambda v: school_names.get(v, v)}.get(key, lambda v: v)(name)
            # With no residents, say how much ground it shares (acres, from today's lines).
            empty = {'acres': round(overlap.get((chamber_key, n_key, key, name), r['aland']) / 4046.86)} if r['pop'] <= 0 else {}
            school = {'key': name, **({'unit': True} if name in unit_ids else {})} if key in ('high', 'elem') else {}
            rows.append({'name': label, **empty, **school, **({'key': name} if key in ('place', 'township') else {}),
                         **({'county': name.split('|')[1]} if key == 'township' else {}), 'pop': int(r['pop']),
                         'pop_share': round(r['pop'] / district_pop, 4) if district_pop else 0,
                         'share': round(r['aland'] / district_land, 4) if district_land else 0,
                         'whole': bool(r['pop'] >= t['pop'] and r['aland'] >= t['aland'] * 0.999)})
        rows.sort(key=lambda c: (-c['pop'], -c['share'], str(c['name'])))
        return rows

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
            # The saved area reaches far enough to fill a wide desktop frame beside a tall district,
            # and a tall phone frame above and below a wide one, so the map never ends in a blank band.
            vx0, vy0, vx1, vy1 = view.bounds
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            half_w = max((x1 - x0) / 2 + size * 0.5, (vy1 - vy0) * 1.25)
            half_h = max((y1 - y0) / 2 + size * 0.5, (vx1 - vx0) / 0.6 / 2 * 1.05)
            ctx = box(cx - half_w, cy - half_h, cx + half_w, cy + half_h)
            f = Frame(ctx, 3000)
            tol = size / 900
            sub = blocks[blocks['house' if chamber == 'House' else 'senate'] == n]
            dpop, dland = int(sub['pop'].sum()), int(sub['aland'].sum())
            ck = 'house' if chamber == 'House' else 'senate'
            county_rows = tally(sub, 'county', dpop, dland)
            township_rows = tally(sub, 'township', dpop, dland, ck, n)
            muni_rows = tally(sub, 'place', dpop, dland, ck, n)
            ward_rows = tally(sub, 'ward', dpop, dland)
            high_rows = tally(sub, 'high', dpop, dland)
            elem_rows = tally(sub, 'elem', dpop, dland)
            # Everyone not counted in a listed town; a dropped sliver town has no residents by rule.
            unincorporated = dpop - sum(r['pop'] for r in muni_rows)
            # Residents outside any township: Chicago (counted by ward instead) and commission counties.
            share = lambda v: {'pop': int(v), 'pop_share': round(v / dpop, 4) if dpop else 0}
            in_chicago = int(sub.loc[sub['cousub'].eq('Chicago city'), 'pop'].sum())
            no_township = dpop - sum(r['pop'] for r in township_rows) - in_chicago
            township_other = {k: share(v) for k, v in (('chicago', in_chicago), ('none', no_township)) if v}
            # Anyone the Census places in no school district of a set (none expected in Illinois).
            school_other = {k: share(v) for k, v in (('high', dpop - sum(r['pop'] for r in high_rows)),
                                                     ('elementary', dpop - sum(r['pop'] for r in elem_rows))) if v}
            own_towns = {r.pop('key') for r in muni_rows}
            own_townships = {r.pop('key') for r in township_rows}
            own_wards = {r['name'] for r in ward_rows}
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

            cover = county_rows
            county_lines = unary_union([clip(c.boundary) for c in counties.iloc[counties.sindex.query(ctx)].geometry])
            # Leave out the Lake Michigan shoreline: it is a county edge, but the water already shows it.
            shore = unary_union([clip(s) for s in states.iloc[states.sindex.query(ctx)].geometry]).boundary
            county_lines = county_lines.difference(shore.buffer(size * 0.004))
            near_twp = townships.iloc[townships.sindex.query(ctx)]
            township_lines = unary_union([clip(t.boundary.simplify(tol)) for t in near_twp.geometry]).difference(county_lines.buffer(size * 0.002)).difference(shore.buffer(size * 0.004))
            # The district's own townships come first. Every label sits at the center of the whole
            # township ('at'). When that center lies outside the district's own box, the label also
            # carries the center of the part inside that box ('near'), which the page uses only when
            # the true center is off screen, so a township the district takes in is never unnamed.
            def twp_point(geom):
                lp = label_point(geom)
                if ctx.contains(lp):
                    return lp
                part = geom.intersection(ctx)
                return label_point(part) if not part.is_empty and part.area > 0 else lp

            def twp_near(geom, lp):
                if view.contains(lp):
                    return {}
                part = geom.intersection(view)
                if part.is_empty or part.area <= 0:
                    return {}
                np_ = label_point(part)
                return {'near': f.pt(np_.x, np_.y)}
            def spots(geom, lp, *extra):
                """Spare places for a township or school district name when its own point is taken:
                points well inside the area's part on this map, nearest the label point first. Every
                place a name can go (its point, near, alt and these) lies inside its own area, so a
                name that moves never lands in a neighbor."""
                part = geom.intersection(ctx)
                for q in (lp, *extra):
                    if q is not None and not geom.buffer(max(1.0, size * 0.0005)).contains(q):
                        raise SystemExit(f'{chamber} {n}: a label point falls outside its own area')
                if part.is_empty or part.area <= 0:
                    return {}
                inner = part.buffer(-size * 0.006)
                if inner.is_empty or inner.area <= 0:
                    inner = part
                x0, y0, x1, y1 = inner.bounds
                step = max(x1 - x0, y1 - y0) / 14
                if step <= 0:
                    return {}
                xs, ys = np.meshgrid(np.arange(x0 + step / 2, x1, step), np.arange(y0 + step / 2, y1, step))
                xs, ys = xs.ravel(), ys.ravel()
                ok = shapely.contains_xy(inner, xs, ys)
                xs, ys = xs[ok], ys[ok]
                order = np.argsort((xs - lp.x) ** 2 + (ys - lp.y) ** 2)[:10]
                return {'spots': [f.pt(float(xs[i]), float(ys[i])) for i in order]}
            own_twp, other_twp = [], []
            for _, t in near_twp.iterrows():
                if t['key'] in own_townships:
                    inside = g.intersection(t.geometry)
                    lp = twp_point(t.geometry)
                    own_twp.append({'name': t['label'], 'county': t['key'].split('|')[1], 'at': f.pt(lp.x, lp.y), **twp_near(t.geometry, lp), **spots(t.geometry, lp), 'in': True, 'area': max(inside.area, 1)})
                    continue
                part = t.geometry.intersection(view)
                if part.is_empty or part.area < view.area * 0.012:
                    continue
                lp = twp_point(t.geometry)
                other_twp.append({'name': t['label'], 'at': f.pt(lp.x, lp.y), **twp_near(t.geometry, lp), **spots(t.geometry, lp), 'area': part.area})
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
                rows_by_ward = {r['name']: r for r in ward_rows}
                for _, w in near_w.iterrows():
                    if int(w.ward) in own_wards:
                        inside = g.intersection(w.geometry)
                        lp = label_point(inside if not inside.is_empty else w.geometry)
                        own_w.append({'name': f'Ward {w.ward}', 'at': f.pt(lp.x, lp.y), 'in': True, 'area': max(inside.area, 1)})
                        r = rows_by_ward[int(w.ward)]
                        cover_w.append({'ward': int(w.ward), 'pop': r['pop'], 'pop_share': r['pop_share'],
                                        'share': r['share'], 'whole': r['whole']})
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
                    ward_out = {'wards': sorted(cover_w, key=lambda w: (-w['pop'], -w['share'])),
                                'ward_lines': f.path(ward_lines.simplify(tol * 2), closed=False), 'ward_labels': labels_w}
            # School districts: one set of lines and labels for high school and unit districts, one for
            # elementary and unit districts. Labels sit at each district's center, like townships.
            near_sch = schools.iloc[schools.sindex.query(ctx)]
            school_out = {}
            for part_name, kinds, rows_s in (('high', ('unit', 'secondary'), high_rows), ('elementary', ('unit', 'elementary'), elem_rows)):
                lay = near_sch[near_sch['kind'].isin(kinds)]
                own_ids = {r.pop('key') for r in rows_s}
                if lay.empty:
                    continue
                lines = unary_union([clip(x.boundary.simplify(tol)) for x in lay.geometry]).difference(shore.buffer(size * 0.004))
                own_l, other_l, shapes_s = [], [], []
                for _, sd in lay.iterrows():
                    if sd['geoid'] in own_ids:
                        inside = g.intersection(sd.geometry)
                        lp = twp_point(sd.geometry)
                        # A second spot, the center of the part inside this district, for when the
                        # first is taken by another name.
                        ip = label_point(inside) if not inside.is_empty and inside.area > 0 else lp
                        own_l.append({'name': school_label(sd['name']), 'full': sd['name'], 'at': f.pt(lp.x, lp.y), **twp_near(sd.geometry, lp),
                                      'alt': f.pt(ip.x, ip.y), **spots(sd.geometry, lp, ip), 'in': True, 'area': max(inside.area, 1)})
                        part = simp(clip(sd.geometry), tol * 1.5)
                        if not part.is_empty:
                            shapes_s.append({'name': sd['name'], 'd': f.path(part)})
                        continue
                    part = sd.geometry.intersection(view)
                    if part.is_empty or part.area < view.area * 0.012:
                        continue
                    lp = twp_point(sd.geometry)
                    other_l.append({'name': school_label(sd['name']), 'full': sd['name'], 'at': f.pt(lp.x, lp.y), **twp_near(sd.geometry, lp), **spots(sd.geometry, lp), 'area': part.area})
                labels_s = sorted(own_l, key=lambda t: -t['area']) + sorted(other_l, key=lambda t: -t['area'])
                for t in labels_s:
                    t.pop('area')
                school_out[part_name] = {'districts': rows_s, 'lines': f.path(lines.simplify(tol * 3), closed=False),
                                         'labels': labels_s, 'shapes': shapes_s}
            if school_other:
                school_out['other'] = school_other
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
                within = p['PLACEFP'] in own_towns
                shown = (inside if within and not inside.is_empty else p.geometry.intersection(view))
                if shown.is_empty:
                    continue
                lp = label_point(shown)
                towns.append({'name': p['NAME'], 'pop': int(p['pop']), 'in': within, 'at': f.pt(lp.x, lp.y)})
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

            # Shapes of the district's own counties, townships and wards, so a tap on a name in the
            # list under the map can outline it.
            def shapes(layer, names, label):
                out_s = []
                for _, r in layer.iloc[layer.sindex.query(ctx)].iterrows():
                    if r[label] in names:
                        part = simp(clip(r.geometry), tol * 1.5)
                        if not part.is_empty:
                            name = int(r[label]) if label == 'ward' else r['label'] if label == 'key' else r[label]
                            out_s.append({'name': name, **({'county': r['key'].split('|')[1]} if label == 'key' else {}), 'd': f.path(part)})
                return out_s
            il_near = il_counties.copy()
            highlight = {'county': shapes(il_near, {c['name'] for c in county_rows}, 'NAME'),
                         'township': shapes(townships, own_townships, 'key')}
            if wards is not None and own_wards:
                highlight['ward'] = shapes(wards, own_wards, 'ward')

            land = [{'name': s['STUSPS'], 'd': f.path(simp(clip(s.geometry), tol * 2)), 'il': s['STATEFP'] == IL}
                    for _, s in states.iloc[states.sindex.query(ctx)].iterrows() if not clip(s.geometry).is_empty]

            out = {
                'chamber': chamber, 'district': n,
                'title': f'{ordinal(n)} {"Representative" if chamber == "House" else "Legislative"} District',
                'box': f.box(view), 'extent': f.box(ctx),
                'district_path': f.path(simp(g)),
                'land': land, 'neighbors': neighbors, 'adjacent': sorted(adjacent),
                'population': dpop, 'land_sq_mi': round(dland / 2589988.11, 1),
                'townships': township_rows, 'township_other': township_other,
                'municipalities': muni_rows, 'unincorporated': {'pop': unincorporated, 'pop_share': round(unincorporated / dpop, 4) if dpop else 0},
                'shapes': highlight, 'unit_m': round(1 / f.s, 3),
                'township_lines': f.path(township_lines.simplify(tol * 3), closed=False), 'township_labels': township_labels,
                'municipal': muni_shapes,
                'counties': cover, 'county_lines': f.path(county_lines.simplify(tol * 3), closed=False), 'county_labels': county_labels,
                'towns': towns,
                'overview': state_frame.path(g.simplify(800)),
                'area_sq_mi': round(g.area / 2589988.11, 1),
                'source': {'plan': '2021 Illinois redistricting plan (first used in the 2022 election)',
                           'data': f'U.S. Census Bureau {vintage[chamber]} cartographic boundary files',
                           'counts': f'U.S. Census Bureau {vintage.get("blocks", "2020 Census blocks")}'},
            }
            out.update(ward_out)
            out['schools'] = school_out
            out['source']['schools'] = f'U.S. Census Bureau {vintage.get("schools", "")} school district files'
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


def audit(src, old_dir, out_md):
    """Compare the maps just built (exact block counts) with an earlier build, and check the totals."""
    old_dir, lines = Path(old_dir), []
    blocks = pd.read_csv(src / 'blocks.csv', usecols=['pop', 'house', 'senate'])
    total = int(blocks['pop'].sum())
    lines += ['# District map audit', '',
              f'- Illinois population in the 2020 blocks: {total:,}',
              f'- People in blocks outside every House district: {int(blocks.loc[blocks.house == 0, "pop"].sum()):,}',
              f'- People in blocks outside every Senate district: {int(blocks.loc[blocks.senate == 0, "pop"].sum()):,}']
    new = {(c, n): json.loads((OUT / f'{c}-{n}.json').read_text()) for c, k in (('House', 118), ('Senate', 59)) for n in range(1, k + 1)}
    for c, k in (('House', 118), ('Senate', 59)):
        pops = [new[(c, n)]['population'] for n in range(1, k + 1)]
        ideal = total / k
        lines.append(f'- {c}: total {sum(pops):,}; smallest {min(pops):,} ({min(pops)/ideal-1:+.2%}), largest {max(pops):,} ({max(pops)/ideal-1:+.2%}) vs ideal {ideal:,.0f}')
    bad = [n for n in range(1, 60) if new[('Senate', n)]['population'] != new[('House', 2*n-1)]['population'] + new[('House', 2*n)]['population']]
    lines.append(f'- Senate districts whose population is not the sum of their two House districts: {bad or "none"}')
    kinds = json.loads((src / 'cousub-kinds.json').read_text()) if (src / 'cousub-kinds.json').exists() else {}
    lines += ['', '## Census county subdivisions that are not townships', '', f'```\n{json.dumps(kinds, indent=1)}\n```', '']
    lines += ['## Changes from the live maps', '', 'Added = in the district by the block count but missing before. Removed = listed before but no block of it lies in the district.', '']
    counts = {'Municipalities': [0, 0], 'Townships': [0, 0], 'Counties': [0, 0], 'Wards': [0, 0]}
    detail = []
    for (c, n), d in new.items():
        f = old_dir / f'{c}-{n}.json'
        if not f.exists():
            continue
        o = json.loads(f.read_text())
        pairs = {'Municipalities': ({t['name'] for t in o.get('towns', []) if t.get('in')}, {m['name'] for m in d['municipalities']}),
                 'Townships': ({t['name'] for t in o.get('townships', [])}, {t['name'] for t in d['townships']}),
                 'Counties': ({x['name'] for x in o.get('counties', [])}, {x['name'] for x in d['counties']}),
                 'Wards': ({w['ward'] for w in o.get('wards') or []}, {w['ward'] for w in d.get('wards') or []})}
        parts = []
        for label, (a, b) in pairs.items():
            add, rem = sorted(b - a, key=str), sorted(a - b, key=str)
            counts[label][0] += len(add); counts[label][1] += len(rem)
            if label == 'Townships':
                rem_real = [r for r in rem if str(r).endswith('Township')]
                if add or rem_real:
                    parts.append(f'{label} +{add} -{rem_real}' + (f' (and {len(rem) - len(rem_real)} non-townships dropped)' if len(rem) > len(rem_real) else ''))
                elif rem:
                    parts.append(f'{len(rem)} non-townships dropped from the township list')
            elif add or rem:
                parts.append(f'{label} +{add} -{rem}')
        if parts:
            detail.append(f'- **{c} {n}** ({d["population"]:,} people): ' + '; '.join(parts))
    lines += [f'- {k}: {a} added, {r} removed' for k, (a, r) in counts.items()] + [''] + detail
    Path(out_md).parent.mkdir(parents=True, exist_ok=True)
    Path(out_md).write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines[:12]))


def preview(src, chamber='House', district='59', out='/tmp/district-preview.geojson'):
    """One district in longitude/latitude, for the street-map comparison screenshot."""
    g = gpd.read_file(src / f'{chamber}.geojson')
    g[g['district'] == int(district)].to_file(out, driver='GeoJSON')


if __name__ == '__main__':
    mode, src = sys.argv[1], Path(sys.argv[2])
    {'fetch': fetch, 'build': build, 'preview': preview, 'audit': audit}[mode](src, *sys.argv[3:])
