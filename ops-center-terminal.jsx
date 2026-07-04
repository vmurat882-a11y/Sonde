import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Terminal, Plus, X, Copy, Check, Search, Command, Circle,
  ChevronRight, Sun, Moon
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Command catalogue (Faz 3–9 of the roadmap)                         */
/* ------------------------------------------------------------------ */
const CATALOGUE = {
  apache: ["status", "workers", "vhosts", "modules", "restart", "configtest", "logs", "requests", "connections", "scoreboard", "ssl", "keepalive"],
  nginx: ["status", "reload", "upstreams", "cache", "logs", "workers", "connections", "requests", "configtest", "ssl"],
  jboss: ["status", "heap", "threads", "gc", "datasource", "deployment", "jms", "transaction", "cache", "server", "domain", "cluster"],
  oc: ["pods", "nodes", "routes", "deployments", "events", "logs", "projects", "storage", "pvc", "secrets"],
  dt: ["problems", "services", "hosts", "processes", "metrics", "anomalies", "traces", "logs", "alerts"],
  linux: ["cpu", "memory", "disk", "network", "io", "process", "users", "services", "journal", "uptime"],
  docker: ["ps"],
  k8s: ["nodes"],
  ai: ["analyze apache", "analyze jboss", "explain heap", "summarize logs", "find bottleneck", "compare yesterday", "generate report", "root-cause", "predict failure"],
};
const SYSTEMS = Object.keys(CATALOGUE);
const ALL_COMMANDS = SYSTEMS.flatMap((sys) => CATALOGUE[sys].map((c) => `${sys} ${c}`));

/* ------------------------------------------------------------------ */
/*  Mock execution engine — stands in for the real Backend API/SSH     */
/*  layer described in Faz 2. Deterministic-ish fake telemetry.        */
/* ------------------------------------------------------------------ */
function rnd(min, max, decimals = 0) {
  const v = Math.random() * (max - min) + min;
  return decimals ? v.toFixed(decimals) : Math.floor(v);
}

function mockOutput(system, cmd, rest) {
  const line = `${system} ${cmd}${rest ? " " + rest.join(" ") : ""}`;
  const templates = {
    apache: {
      status: () => `Apache/2.4.58 — RUNNING\nUptime: 14d 06h 22m\nWorkers: ${rnd(20, 80)} busy / 150 total\nReq/sec: ${rnd(120, 640, 1)}\nCPU ${rnd(4, 22)}%  MEM ${rnd(180, 512)}MB`,
      workers: () => `PID     STATUS   CPU%   REQS\n${Array.from({ length: 5 }).map(() => `${rnd(1000, 9999)}   busy     ${rnd(1, 30)}%    ${rnd(1, 999)}`).join("\n")}`,
      vhosts: () => `api.internal.corp        :443  ACTIVE\nadmin.internal.corp      :443  ACTIVE\nlegacy.internal.corp     :80   ACTIVE (no TLS)`,
      restart: () => `Sending graceful restart signal...\nApache HTTP Server restarted in ${rnd(1, 3, 1)}s`,
      configtest: () => `Syntax OK`,
      logs: () => `[warn] client denied by server config\n[notice] AH00094: Command line: '/usr/sbin/httpd'\n[error] script not found or unable to stat`,
    },
    nginx: {
      status: () => `nginx/1.25.3 — active (running)\nWorker processes: ${rnd(2, 8)}\nActive connections: ${rnd(40, 900)}\nReq/sec: ${rnd(200, 1200, 1)}`,
      reload: () => `Signal HUP sent — configuration reloaded cleanly`,
      upstreams: () => `upstream backend_api: 3/3 healthy\nupstream backend_static: 2/2 healthy`,
      configtest: () => `nginx: configuration file /etc/nginx/nginx.conf test is successful`,
    },
    jboss: {
      status: () => `JBoss EAP 7.4 — running (standalone)\nUptime: 9d 02h 11m`,
      heap: () => `Heap: ${rnd(2, 6)}.${rnd(0, 9)}GB / 8GB used (${rnd(35, 88)}%)\nGC pauses (last hr): ${rnd(2, 40)}`,
      threads: () => `Thread pool "default": ${rnd(10, 60)}/200 active`,
      gc: () => `G1 Young GC — ${rnd(3, 40)} collections, avg pause ${rnd(8, 120)}ms`,
    },
    oc: {
      pods: () => `NAME                        READY   STATUS    RESTARTS\napi-gateway-7c9d8-x2v4      1/1     Running   0\nauth-service-5f7b6-z9k1     1/1     Running   2\nworker-queue-9b2c1-m4p7     0/1     Pending   0`,
      nodes: () => `node-01   Ready   control-plane   14d\nnode-02   Ready   worker          14d\nnode-03   Ready   worker          9d`,
      routes: () => `api.example.com     → svc/api-gateway:8080     TLS edge`,
      events: () => `Warning  BackOff   pod/worker-queue-9b2c1   Back-off restarting failed container`,
    },
    dt: {
      problems: () => `P-24019  OPEN    Response time degradation — checkout-service\nP-24022  CLOSED  High CPU — node-03`,
      services: () => `checkout-service   99.94% avail   p95 ${rnd(120, 800)}ms\nauth-service       99.99% avail   p95 ${rnd(40, 200)}ms`,
      hosts: () => `host-web-01   CPU ${rnd(10, 90)}%   MEM ${rnd(20, 85)}%`,
      anomalies: () => `Anomaly detected: DB connection pool exhaustion risk (confidence ${rnd(60, 97)}%)`,
    },
    linux: {
      cpu: () => `Load average: ${rnd(0, 4, 2)} ${rnd(0, 4, 2)} ${rnd(0, 4, 2)}\nCPU: ${rnd(3, 95)}% used across ${rnd(4, 32)} cores`,
      memory: () => `MemTotal: 32GB  Used: ${rnd(8, 28)}GB  Free: ${rnd(2, 12)}GB  Cache: ${rnd(2, 8)}GB`,
      disk: () => `/dev/sda1   ${rnd(40, 92)}% used   ${rnd(20, 400)}GB free`,
      uptime: () => `up ${rnd(1, 60)} days, load average: ${rnd(0, 3, 2)}, ${rnd(0, 3, 2)}, ${rnd(0, 3, 2)}`,
    },
    docker: { ps: () => `CONTAINER   IMAGE            STATUS\nc3f2a1b9    nginx:1.25       Up 3 days\n9e0d7c22    postgres:16      Up 14 days` },
    k8s: { nodes: () => `NAME      STATUS   ROLES           AGE\nnode-01   Ready    control-plane   14d\nnode-02   Ready    worker          14d` },
    ai: {
      default: () => `Analiz tamamlandı.\n→ Olası kök neden: bağlantı havuzu doygunluğu\n→ Önerilen aksiyon: connection pool limitini artır, keepalive süresini düşür\n(bu çıktı simülasyondur — Faz 9'da gerçek AI motoruna bağlanacak)`,
    },
  };

  const sysTemplates = templates[system];
  if (!sysTemplates) return `komut bulunamadı: ${line}`;
  const fn = sysTemplates[cmd] || sysTemplates.default;
  if (!fn) {
    return `${system.toUpperCase()} :: ${cmd}\nDurum: OK\nDeğer: ${rnd(1, 999)}\n(mock veri — backend entegrasyonu Faz 2'de eklenecek)`;
  }
  return fn();
}

/* ------------------------------------------------------------------ */
/*  Theme tokens (CRT phosphor terminal — amber / green)               */
/* ------------------------------------------------------------------ */
const THEMES = {
  amber: {
    bg: "#0b0904", panel: "#141009", border: "#2b2210",
    text: "#e8c988", dim: "#9c8355", accent: "#f0a83c",
    accent2: "#e0672c", danger: "#e2554a", ok: "#8fae5d",
    caret: "#f6c453",
  },
  phosphor: {
    bg: "#050b08", panel: "#0d1611", border: "#173226",
    text: "#a9e8c4", dim: "#5c8a70", accent: "#3ee08b",
    accent2: "#2fb1c9", danger: "#e2554a", ok: "#3ee08b",
    caret: "#6bffb0",
  },
};

const PROMPT_USER = "admin@ops-center";

let tabCounter = 1;
function makeTab(name) {
  tabCounter += 1;
  return {
    id: tabCounter,
    name: name || `sessie-${tabCounter}`,
    history: [],
    historyIdx: -1,
    output: [
      { type: "sys", text: "Enterprise Operations Command Center — CLI v0.1 (Faz 1)" },
      { type: "sys", text: "'help' yazın veya Ctrl+K ile komut paletini açın." },
    ],
  };
}

export default function OpsCenterTerminal() {
  const [theme, setTheme] = useState("amber");
  const t = THEMES[theme];

  const [tabs, setTabs] = useState(() => [makeTab("prod-cluster")]);
  const [activeId, setActiveId] = useState(() => tabs[0].id);
  const activeTab = tabs.find((tb) => tb.id === activeId) || tabs[0];

  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [sugIndex, setSugIndex] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState(null);

  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const paletteInputRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [activeTab?.output, activeId]);

  useEffect(() => {
    if (paletteOpen) setTimeout(() => paletteInputRef.current?.focus(), 10);
  }, [paletteOpen]);

  const updateTab = useCallback((id, updater) => {
    setTabs((prev) => prev.map((tb) => (tb.id === id ? { ...tb, ...updater(tb) } : tb)));
  }, []);

  const pushOutput = useCallback((id, entries) => {
    updateTab(id, (tb) => ({ output: [...tb.output, ...entries] }));
  }, [updateTab]);

  const runCommand = useCallback((raw) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const echo = { type: "cmd", text: trimmed, key: `${activeId}-${Date.now()}-${Math.random()}` };

    updateTab(activeId, (tb) => ({
      history: [...tb.history, trimmed],
      historyIdx: -1,
    }));

    const parts = trimmed.split(/\s+/);
    const [system, cmd, ...rest] = parts;

    if (system === "clear") {
      updateTab(activeId, () => ({ output: [] }));
      return;
    }
    if (system === "help") {
      pushOutput(activeId, [
        echo,
        {
          type: "out",
          text:
            "Kullanılabilir sistemler: " + SYSTEMS.join(", ") +
            "\nFormat: system command [arguments]\nÖrnek: apache status\nKısayollar: ↑/↓ geçmiş · Tab tamamlama · Ctrl+K komut paleti · 'clear' temizle · 'theme amber|phosphor'",
        },
      ]);
      return;
    }
    if (system === "theme" && (cmd === "amber" || cmd === "phosphor")) {
      setTheme(cmd);
      pushOutput(activeId, [echo, { type: "sys", text: `tema değiştirildi: ${cmd}` }]);
      return;
    }
    if (!SYSTEMS.includes(system)) {
      pushOutput(activeId, [echo, { type: "err", text: `komut bulunamadı: ${system}. 'help' yazın.` }]);
      return;
    }
    if (system === "ai") {
      const aiCmd = [cmd, ...rest].join(" ");
      const known = CATALOGUE.ai.includes(aiCmd);
      pushOutput(activeId, [
        echo,
        { type: "out", text: known ? mockOutput("ai", "default", []) : `bilinmeyen ai komutu: ${aiCmd}` },
      ]);
      return;
    }
    if (!cmd || !CATALOGUE[system].includes(cmd)) {
      pushOutput(activeId, [
        echo,
        { type: "err", text: `'${system}' için geçersiz alt komut: ${cmd || "(boş)"}. Seçenekler: ${CATALOGUE[system].join(", ")}` },
      ]);
      return;
    }
    pushOutput(activeId, [echo, { type: "out", text: mockOutput(system, cmd, rest) }]);
  }, [activeId, pushOutput, updateTab]);

  const handleInputChange = (val) => {
    setInput(val);
    if (!val.trim()) { setSuggestions([]); return; }
    const matches = ALL_COMMANDS.filter((c) => c.startsWith(val.trim())).slice(0, 6);
    setSuggestions(val.trim() ? matches : []);
    setSugIndex(0);
  };

  const acceptSuggestion = (s) => {
    setInput(s + " ");
    setSuggestions([]);
    inputRef.current?.focus();
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      if (suggestions.length && suggestions[sugIndex] && input.trim() !== suggestions[sugIndex]) {
        // if a suggestion is highlighted and not exact, let Enter run typed command directly
      }
      runCommand(input);
      setInput("");
      setSuggestions([]);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      if (suggestions.length) acceptSuggestion(suggestions[sugIndex]);
      return;
    }
    if (e.key === "ArrowDown") {
      if (suggestions.length) {
        e.preventDefault();
        setSugIndex((i) => (i + 1) % suggestions.length);
        return;
      }
      e.preventDefault();
      updateTab(activeId, (tb) => {
        const idx = tb.historyIdx <= 0 ? -1 : tb.historyIdx - 1;
        setInput(idx === -1 ? "" : tb.history[tb.history.length - 1 - idx]);
        return { historyIdx: idx };
      });
      return;
    }
    if (e.key === "ArrowUp") {
      if (suggestions.length) {
        e.preventDefault();
        setSugIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      e.preventDefault();
      updateTab(activeId, (tb) => {
        if (!tb.history.length) return {};
        const idx = Math.min(tb.historyIdx + 1, tb.history.length - 1);
        setInput(tb.history[tb.history.length - 1 - idx]);
        return { historyIdx: idx };
      });
      return;
    }
    if (e.key === "Escape") setSuggestions([]);
  };

  useEffect(() => {
    const onGlobalKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return ALL_COMMANDS.slice(0, 40);
    return ALL_COMMANDS.filter((c) => c.includes(q)).slice(0, 40);
  }, [paletteQuery]);

  const copyText = (text, key) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1200);
  };

  const addTab = () => {
    const nt = makeTab();
    setTabs((prev) => [...prev, nt]);
    setActiveId(nt.id);
  };
  const closeTab = (id, e) => {
    e.stopPropagation();
    setTabs((prev) => {
      const next = prev.filter((tb) => tb.id !== id);
      if (!next.length) {
        const fresh = makeTab();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (id === activeId) setActiveId(next[next.length - 1].id);
      return next;
    });
  };

  return (
    <div
      className="w-full h-full flex flex-col rounded-lg overflow-hidden font-mono text-sm select-none"
      style={{ background: t.bg, color: t.text, border: `1px solid ${t.border}`, minHeight: "560px" }}
      onClick={() => inputRef.current?.focus()}
    >
      <style>{`
        @keyframes caretBlink { 0%,49% { opacity: 1 } 50%,100% { opacity: 0 } }
        .term-caret { animation: caretBlink 1s step-end infinite; }
        @media (prefers-reduced-motion: reduce) { .term-caret { animation: none; opacity: 1; } }
        .term-scanlines { background: repeating-linear-gradient(to bottom, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 3px); }
        .term-scroll::-webkit-scrollbar { width: 8px; }
        .term-scroll::-webkit-scrollbar-thumb { background: ${t.border}; border-radius: 4px; }
      `}</style>

      {/* Tab bar */}
      <div
        className="flex items-center gap-1 px-2 pt-2"
        style={{ background: t.panel, borderBottom: `1px solid ${t.border}` }}
        onClick={(e) => e.stopPropagation()}
      >
        {tabs.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setActiveId(tb.id)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-t-md text-xs whitespace-nowrap"
            style={{
              background: tb.id === activeId ? t.bg : "transparent",
              color: tb.id === activeId ? t.accent : t.dim,
              border: `1px solid ${tb.id === activeId ? t.border : "transparent"}`,
              borderBottom: "none",
            }}
          >
            <Terminal size={12} />
            {tb.name}
            <X
              size={12}
              className="opacity-60 hover:opacity-100"
              onClick={(e) => closeTab(tb.id, e)}
            />
          </button>
        ))}
        <button
          onClick={addTab}
          className="flex items-center justify-center w-7 h-7 rounded-md ml-1 opacity-70 hover:opacity-100"
          style={{ color: t.dim }}
          title="Yeni sekme"
        >
          <Plus size={14} />
        </button>

        <div className="ml-auto flex items-center gap-2 pr-1 pb-2">
          <div className="flex items-center gap-1 text-[10px] px-2 py-1 rounded" style={{ color: t.dim }}>
            <Circle size={7} fill={t.ok} color={t.ok} /> SSH
            <Circle size={7} fill={t.ok} color={t.ok} /> REST
            <Circle size={7} fill={t.accent2} color={t.accent2} /> JMX
          </div>
          <button
            onClick={() => setTheme(theme === "amber" ? "phosphor" : "amber")}
            className="flex items-center gap-1 text-[10px] px-2 py-1 rounded"
            style={{ border: `1px solid ${t.border}`, color: t.dim }}
            title="Tema değiştir"
          >
            {theme === "amber" ? <Sun size={11} /> : <Moon size={11} />}
            {theme}
          </button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-1 text-[10px] px-2 py-1 rounded"
            style={{ border: `1px solid ${t.border}`, color: t.dim }}
          >
            <Command size={11} /> K
          </button>
        </div>
      </div>

      {/* Output area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto term-scroll px-4 py-3 space-y-2 term-scanlines"
        style={{ background: t.bg }}
      >
        {activeTab.output.map((entry, i) => (
          <OutputLine key={i} entry={entry} theme={t} copiedKey={copiedKey} onCopy={copyText} idx={i} />
        ))}

        {/* prompt line */}
        <div className="flex items-start gap-2 pt-1">
          <span style={{ color: t.accent }}>{PROMPT_USER}</span>
          <ChevronRight size={14} style={{ color: t.dim, marginTop: 2 }} />
          <div className="flex-1 relative">
            <div className="flex items-center gap-0.5 whitespace-pre">
              <span>{input}</span>
              <span className="term-caret inline-block w-[7px] h-[14px]" style={{ background: t.caret }} />
            </div>
            <input
              ref={inputRef}
              autoFocus
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={onKeyDown}
              className="absolute inset-0 opacity-0 cursor-text"
              spellCheck={false}
            />
            {suggestions.length > 0 && (
              <div
                className="absolute left-0 top-6 mt-1 rounded-md overflow-hidden z-10 min-w-[220px]"
                style={{ background: t.panel, border: `1px solid ${t.border}` }}
              >
                {suggestions.map((s, i) => (
                  <div
                    key={s}
                    onMouseDown={() => acceptSuggestion(s)}
                    className="px-3 py-1.5 text-xs cursor-pointer flex items-center justify-between"
                    style={{
                      background: i === sugIndex ? t.border : "transparent",
                      color: i === sugIndex ? t.accent : t.dim,
                    }}
                  >
                    <span>{s}</span>
                    {i === sugIndex && <span className="text-[10px] opacity-60">Tab ↹</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Status bar */}
      <div
        className="flex items-center justify-between px-3 py-1.5 text-[10px]"
        style={{ background: t.panel, borderTop: `1px solid ${t.border}`, color: t.dim }}
        onClick={(e) => e.stopPropagation()}
      >
        <span>sekme: {activeTab.name} · komut geçmişi: {activeTab.history.length}</span>
        <span>↑↓ geçmiş · Tab tamamlama · Ctrl+K palet · Faz 1/9</span>
      </div>

      {/* Command palette overlay */}
      {paletteOpen && (
        <div
          className="fixed inset-0 flex items-start justify-center pt-24 z-50"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg overflow-hidden"
            style={{ background: t.panel, border: `1px solid ${t.border}` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: `1px solid ${t.border}` }}>
              <Search size={14} style={{ color: t.dim }} />
              <input
                ref={paletteInputRef}
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredPalette[0]) {
                    runCommand(filteredPalette[0]);
                    setPaletteOpen(false);
                    setPaletteQuery("");
                  }
                }}
                placeholder="komut ara: apache status, oc pods, dt problems..."
                className="flex-1 bg-transparent outline-none text-sm"
                style={{ color: t.text }}
              />
            </div>
            <div className="max-h-72 overflow-y-auto term-scroll">
              {filteredPalette.map((c) => (
                <div
                  key={c}
                  onClick={() => {
                    runCommand(c);
                    setPaletteOpen(false);
                    setPaletteQuery("");
                  }}
                  className="px-3 py-2 text-xs cursor-pointer flex items-center gap-2 hover:opacity-100"
                  style={{ color: t.dim }}
                >
                  <Terminal size={12} />
                  {c}
                </div>
              ))}
              {filteredPalette.length === 0 && (
                <div className="px-3 py-4 text-xs text-center" style={{ color: t.dim }}>sonuç yok</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OutputLine({ entry, theme, copiedKey, onCopy, idx }) {
  const key = `${idx}-${entry.text?.slice(0, 8)}`;
  if (entry.type === "cmd") {
    return (
      <div className="flex items-center gap-2" style={{ color: theme.accent }}>
        <span>{PROMPT_USER}</span>
        <ChevronRight size={14} style={{ color: theme.dim }} />
        <span>{entry.text}</span>
      </div>
    );
  }
  const color = entry.type === "err" ? theme.danger : entry.type === "sys" ? theme.dim : theme.text;
  return (
    <div className="group relative pl-0.5">
      <pre className="whitespace-pre-wrap" style={{ color, fontFamily: "inherit" }}>{entry.text}</pre>
      {entry.type === "out" && (
        <button
          onClick={() => onCopy(entry.text, key)}
          className="absolute -right-1 top-0 opacity-0 group-hover:opacity-70 hover:!opacity-100 p-1 rounded"
          style={{ color: theme.dim }}
          title="Kopyala"
        >
          {copiedKey === key ? <Check size={12} /> : <Copy size={12} />}
        </button>
      )}
    </div>
  );
}
