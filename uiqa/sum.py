import json,sys,glob,collections
g=collections.OrderedDict()
for f in sorted(x for a in sys.argv[1:] for x in glob.glob(a+'/**/*.json',recursive=True)):
    for r in json.load(open(f)):
        g.setdefault((r['k'],r['at'],r['state'] if r['k']=='STEP FAILED' else ''),[]).append(r)
for (k,at,_),rs in sorted(g.items(),key=lambda x:(x[0][0],-len(x[1]))):
    print(f"{k} | {at} | n={len(rs)} | {','.join(sorted({r['state'] for r in rs}))[:90]} | {' '.join(sorted({r['tag'] for r in rs}))[:150]} | {rs[0]['text'][:50]!r} {json.dumps(rs[0]['d'],ensure_ascii=False)[:110]}")
