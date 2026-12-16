import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";

import styles from "./HomeMobileSearch.module.css";

const HISTORY_KEY = "home-search-history";
const normalize = (text) => text.toLowerCase().replace(/[\s-]/g, "");

export function SearchIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="m16 16 5 5" />
    </svg>
  );
}

function readHistory() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HISTORY_KEY));
    if (Array.isArray(saved)) return saved.filter(item => typeof item === "string").slice(0, 5);
  } catch { /* Storage may be disabled. */ }
  return [];
}

function SearchField({ onSearch, value, onChange }) {
  return (
    <form className="home-m-search" role="search" onSubmit={event => {
      event.preventDefault();
      onSearch(event.currentTarget.elements.q.value);
    }}>
      <input className="home-m-search__input" type="search" name="q" enterKeyHint="search"
        placeholder="Марка, модель или VIN" autoComplete="off" aria-label="Поиск по каталогу"
        value={value} onChange={onChange} />
      <button className={styles.submit} type="submit" aria-label="Найти"><SearchIcon /></button>
    </form>
  );
}

export default function HomeMobileSearch({ dialogRef, tree, popularBrands, inline }) {
  const router = useRouter();
  const [history, setHistory] = useState([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setHistory(readHistory());
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) dialogRef.current?.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [dialogRef]);

  const options = useMemo(() => {
    const list = [];
    for (const brand of tree) {
      if (!brand.slug || !brand.listings_count) continue;
      const path = `/catalog/${brand.slug}`;
      list.push({ name: brand.name, path, count: brand.listings_count });
      for (const model of brand.models || []) {
        if (!model.slug || !model.listings_count) continue;
        list.push({ name: `${brand.name} ${model.name}`, path: `${path}/${model.slug}`, count: model.listings_count });
      }
    }
    return list.sort((a, b) => b.count - a.count);
  }, [tree]);

  const term = normalize(query);
  const matches = term
    ? options.filter(item => normalize(item.name).includes(term)).slice(0, 6)
    : popularBrands.filter(brand => brand.listings_count > 0 && !history.includes(brand.name)).slice(0, 6);

  function saveHistory(next) {
    setHistory(next);
    try {
      if (next.length) sessionStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(HISTORY_KEY);
    } catch { /* Search still works without storage. */ }
  }

  function search(value) {
    const q = value.trim();
    if (q) {
      saveHistory([q, ...history.filter(item => item.toLowerCase() !== q.toLowerCase())].slice(0, 5));
    }
    const exact = options.find(item => normalize(item.name) === normalize(q));
    dialogRef.current?.close();
    router.push(exact?.path || (q ? { pathname: "/catalog", query: { q } } : "/catalog"));
  }

  return (
    <>
      {inline && <SearchField onSearch={search} />}
      <dialog className={styles.panel} ref={dialogRef} aria-label="Поиск автомобиля"
        onClick={event => { if (event.target === event.currentTarget) dialogRef.current.close(); }}
        onClose={() => setQuery("")}>
        <div className={styles.body}>
          <div className={styles.row}>
            <SearchField onSearch={search} value={query} onChange={event => setQuery(event.target.value)} />
            <button type="button" className={styles.close} aria-label="Закрыть поиск" onClick={() => dialogRef.current.close()}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M5 5l14 14M19 5 5 19" />
              </svg>
            </button>
          </div>
          {!query && history.length > 0 && (
            <>
              <div className={styles.label}>Недавние запросы
                <button type="button" onClick={() => saveHistory([])}>Очистить</button>
              </div>
              {history.map(name => (
                <button key={name} type="button" className={styles.item} onClick={() => search(name)}>{name}</button>
              ))}
            </>
          )}
          {matches.length > 0 && (
            <>
              <div className={styles.label}>{term ? "В каталоге" : "Популярные марки"}</div>
              {matches.map(item => (
                <button type="button" key={item.path || item.slug} className={styles.item} onClick={() => search(item.name)}>
                  {item.name}<span>{item.count ?? item.listings_count}</span>
                </button>
              ))}
            </>
          )}
          {query.trim() && <button className={styles.all} type="button" onClick={() => search(query)}>Искать «{query.trim()}» в каталоге</button>}
        </div>
      </dialog>
    </>
  );
}
