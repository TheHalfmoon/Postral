"""Measure only the supplied test process and its WebView descendants."""
import sys,psutil,time,json,statistics
host=psutil.Process(int(sys.argv[1]))
assert host.name()=='postral-desktop.exe'
def sample():
    rows={}
    for p in [host]+host.children(recursive=True):
        try:
            cpu=p.cpu_times()
            mem=p.memory_info()
            rows[(p.pid,p.create_time())]=(cpu.user+cpu.system,mem.rss,mem.private)
        except psutil.NoSuchProcess:pass
    assert len(rows)>1
    return rows
t=time.monotonic();rows=sample();cpu=0;samples=[]
for i in range(20):
    time.sleep(1)
    current=sample()
    cpu+=sum(max(0,current[p][0]-rows[p][0]) for p in current.keys()&rows.keys())
    samples.append([len(current),sum(p[1] for p in current.values()),sum(p[2] for p in current.values())])
    rows=current
seconds=time.monotonic()-t
print(json.dumps(dict(context='Hidden desktop and WebView2, development build, CDP enabled. Process RSS sum can count shared pages twice. CPU excludes short-lived children between samples.',seconds=round(seconds,3),cpuOneCorePct=round(100*cpu/seconds,3),medianRssBytes=statistics.median(p[1] for p in samples),medianPrivateBytes=statistics.median(p[2] for p in samples),processCountRssPrivate=samples)))
