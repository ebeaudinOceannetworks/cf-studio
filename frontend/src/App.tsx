import { useEffect, useMemo, useRef, useState } from 'react';
import MapView from './Map';
import PlotWidget from './PlotWidget';
import DateHeatmap from './DateHeatmap';
import { isUnassignedStation } from './colors';

export default function App() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [folderPath, setFolderPath] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [remembering, setRemembering] = useState<boolean>(false);
  const [remembered, setRemembered] = useState<boolean>(false);

  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const [dateFilter, setDateFilter] = useState<string>('All');
  const [selectedNation, setSelectedNation] = useState<string>('All');
  const [heatMode, setHeatMode] = useState<'display' | 'selection'>('display');
  const [drawTransect, setDrawTransect] = useState<boolean>(false);
  const [showStations, setShowStations] = useState<boolean>(true);
  const [showUnassigned, setShowUnassigned] = useState<boolean>(true);
  const [showTimeline, setShowTimeline] = useState<boolean>(false);
  const [showBathyCoverage, setShowBathyCoverage] = useState<boolean>(false);
  const [mode, setMode] = useState<'explore' | 'studio'>('explore');

  const communityStations = useMemo(() => {
    return (data?.stations || []).filter((st: any) => (
      selectedNation === 'All' ||
      (st.community && st.community.toLowerCase().includes(selectedNation.toLowerCase()))
    ));
  }, [data, selectedNation]);

  const filteredStations = useMemo(() => {
    return communityStations.filter((st: any) => {
      const matchesDate = dateFilter === 'All' || (st.dates || []).some((d: string) => d.startsWith(dateFilter));
      const isUnassigned = isUnassignedStation(st);
      const matchesKind = isUnassigned ? showUnassigned : showStations;
      return matchesDate && matchesKind;
    });
  }, [communityStations, dateFilter, showStations, showUnassigned]);

  const heatmapStations = heatMode === 'selection'
    ? communityStations.filter((st: any) => selectedStations.includes(st.id))
    : communityStations;

  const mapFocus = useMemo(() => {
    if (selectedNation === 'All' || !communityStations.length) return null;
    return {
      token: selectedNation,
      lats: communityStations.map((st: any) => st.lat),
      lons: communityStations.map((st: any) => st.lon),
    };
  }, [selectedNation, communityStations]);

  const fetchSummary = () => {
    fetch('/api/summary')
      .then((res) => res.json())
      .then((json) => {
        setData(json);
        if (json.default_folder) setFolderPath(json.default_folder);
        setError(null);
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => { fetchSummary(); }, []);

  const handleFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setRemembered(false);
    fetch('/api/load_folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_path: folderPath }),
    })
      .then(async (res) => {
        const resData = await res.json();
        if (!res.ok) throw new Error(resData.detail || 'Failed to load folder');
        setSelectedStations([]);
        fetchSummary();
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  const handleRememberPath = () => {
    setRemembering(true);
    setError(null);
    setRemembered(false);
    fetch('/api/remember_folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_path: folderPath }),
    })
      .then(async (res) => {
        const resData = await res.json();
        if (!res.ok) throw new Error(resData.detail || 'Failed to remember folder');
        if (resData.folder_path) setFolderPath(resData.folder_path);
        setRemembered(true);
      })
      .catch((err) => setError(err.message))
      .finally(() => setRemembering(false));
  };

  const handleStationClick = (id: string, shiftKey: boolean) => {
    if (shiftKey) {
      setSelectedStations((prev) => (prev.includes(id) ? prev.filter((st) => st !== id) : [...prev, id]));
      return;
    }
    setSelectedStations([id]);
  };

  const handleAreaSelect = (ids: string[], additive: boolean) => {
    setSelectedStations((prev) => {
      if (!additive) return ids;
      const have = new Set(prev);
      const next = [...prev];
      for (const id of ids) {
        if (have.has(id)) continue;
        have.add(id);
        next.push(id);
      }
      return next;
    });
  };

  const removeStation = (id: string) => {
    setSelectedStations((prev) => prev.filter((st) => st !== id));
  };

  const dragFrom = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const reorderStations = (from: number, to: number) => {
    setSelectedStations((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const selectedLabels = selectedStations.map((id) => {
    const st = (data?.stations || []).find((s: any) => s.id === id);
    return st?.short_label || st?.label || id;
  });

  const selectedDates = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const st of data?.stations || []) {
      if (!selectedStations.includes(st.id)) continue;
      for (const d of st.cast_dates || st.dates || []) {
        if (!d || d === 'Unknown') continue;
        counts[d] = (counts[d] || 0) + 1;
      }
    }
    return Object.keys(counts).sort().map((d) => ({
      date: d,
      label: `${d} (${counts[d]} cast${counts[d] === 1 ? '' : 's'})`,
    }));
  }, [data, selectedStations]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <h1>Community Fishers</h1>
        <p className="subtitle">Plot Studio</p>

        <form onSubmit={handleFolderSubmit} style={{ marginBottom: 15 }}>
          <label className="field-label">Data folder</label>
          <input
            className="input"
            type="text"
            value={folderPath}
            onChange={(e) => {
              setFolderPath(e.target.value);
              setRemembered(false);
            }}
            style={{ marginBottom: 8 }}
          />
          <div className="btn-row">
            <button type="submit" className="btn btn-ocean" disabled={loading}>
              {loading ? 'Scanning…' : 'Load folder'}
            </button>
            <button
              type="button"
              className="btn btn-forest"
              onClick={handleRememberPath}
              disabled={remembering || !folderPath.trim()}
            >
              {remembering ? 'Saving…' : remembered ? 'Path saved' : 'Remember path'}
            </button>
          </div>
        </form>

        {error && <div className="error-box">{error}</div>}

        <label className="field-label">Nation / community</label>
        <select
          className="select"
          value={selectedNation}
          onChange={(e) => setSelectedNation(e.target.value)}
          style={{ marginBottom: 14 }}
        >
          <option value="All">All communities</option>
          {data?.nations?.map((n: string) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>

        <div className="panel">
          <DateHeatmap
            stations={heatmapStations}
            dateFilter={dateFilter}
            onSelect={setDateFilter}
            mode={heatMode}
            onMode={setHeatMode}
            selectionEmpty={selectedStations.length === 0}
          />
        </div>

        <div className="panel" style={{ marginBottom: 0 }}>
          <strong>Selected ({selectedStations.length})</strong>
          <p className="muted" style={{ margin: '6px 0' }}>
            Click a station. Shift-click to add. Drag a row to reorder.
          </p>
          <ol className="selected-list">
            {selectedLabels.map((label, i) => {
              const id = selectedStations[i];
              return (
                <li
                  key={id}
                  draggable
                  className={dragOver === i ? 'drag-over' : undefined}
                  onDragStart={(e) => {
                    dragFrom.current = i;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(i));
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOver !== i) setDragOver(i);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragFrom.current ?? Number(e.dataTransfer.getData('text/plain'));
                    reorderStations(from, i);
                    dragFrom.current = null;
                    setDragOver(null);
                  }}
                  onDragEnd={() => {
                    dragFrom.current = null;
                    setDragOver(null);
                  }}
                >
                  <span className="selected-item">
                    <span className="drag-handle" aria-hidden="true">⋮⋮</span>
                    <span>{label}</span>
                    <button
                      type="button"
                      className="selected-remove"
                      aria-label={`Remove ${label}`}
                      title="Remove from selection"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => removeStation(id)}
                    >
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
          <button type="button" className="btn btn-danger" onClick={() => setSelectedStations([])}>
            Clear selection
          </button>
        </div>
      </aside>

      <div className={`main mode-${mode}`}>
        <div className="mode-bar">
          <div className="heat-toggle">
            <button type="button" className={mode === 'explore' ? 'on' : ''} onClick={() => setMode('explore')}>
              Explore
            </button>
            <button type="button" className={mode === 'studio' ? 'on' : ''} onClick={() => setMode('studio')}>
              Studio
            </button>
          </div>
          {mode === 'explore' && (
            <span className="muted">
              {dateFilter === 'All' ? 'All dates on the map' : `Map date: ${dateFilter}`}
            </span>
          )}
        </div>

        <div className="map-pane">
          <MapView
            stations={filteredStations}
            selectedIds={selectedStations}
            showLine={drawTransect && selectedStations.length > 1}
            drawTransect={drawTransect}
            showStations={showStations}
            showUnassigned={showUnassigned}
            showTimeline={showTimeline}
            showBathyCoverage={showBathyCoverage}
            bathyCoverages={data?.bathy_coverages || []}
            bathySkipped={data?.bathy_skipped || []}
            maxBathyMb={data?.max_bathy_mb || 100}
            onDrawTransect={setDrawTransect}
            onShowStations={setShowStations}
            onShowUnassigned={setShowUnassigned}
            onShowTimeline={setShowTimeline}
            onShowBathyCoverage={setShowBathyCoverage}
            focus={mapFocus}
            active={mode === 'explore'}
            onStationSelect={handleStationClick}
            onAreaSelect={handleAreaSelect}
          />
        </div>

        <div className="widget-pane">
          {data && (
            <PlotWidget
              id="main-plot"
              availableVars={data.variables || []}
              availablePlotTypes={data.plot_types || []}
              availableDates={selectedDates}
              selectedStations={selectedStations}
              selectedLabels={selectedLabels}
              globalDate={dateFilter}
              visible={mode === 'studio'}
            />
          )}
        </div>
      </div>
    </div>
  );
}
