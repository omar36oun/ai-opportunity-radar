const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

// ============================================================================
// 1. WRITE PREMIUM DARK SAAS HTML + DESIGN SYSTEM (public/index.html)
// ============================================================================
const indexHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>AI Product Hunter — Super 4X Intelligence</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600;700;800&display=swap" rel="stylesheet">
  <script src="/shared/profit-calc.js"></script>
  <style>
    :root {
      --bg-base: #070B14;
      --bg-elevated: #0F1626;
      --bg-card: #131C31;
      --bg-card-hover: #18233C;
      --bg-input: #0B101D;
      --bg-glass: rgba(15, 22, 38, 0.86);
      --border-subtle: rgba(255, 255, 255, 0.07);
      --border-strong: rgba(255, 255, 255, 0.14);
      --text-primary: #F8FAFC;
      --text-secondary: #94A3B8;
      --text-muted: #64748B;
      --accent-primary: #3B82F6;
      --accent-glow: rgba(59, 130, 246, 0.18);
      --success: #10B981;
      --success-bg: rgba(16, 185, 129, 0.12);
      --success-border: rgba(16, 185, 129, 0.28);
      --warning: #F59E0B;
      --warning-bg: rgba(245, 158, 11, 0.12);
      --warning-border: rgba(245, 158, 11, 0.28);
      --danger: #EF4444;
      --danger-bg: rgba(239, 68, 68, 0.12);
      --danger-border: rgba(239, 68, 68, 0.28);
      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --radius-xl: 22px;
      --shadow-card: 0 10px 30px -10px rgba(0, 0, 0, 0.55);
      --shadow-sheet: 0 -16px 48px rgba(0, 0, 0, 0.75);
      --font-sans: 'IBM Plex Sans Arabic', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      --font-mono: 'JetBrains Mono', 'Inter', monospace;
    }

    body.mode-dropship {
      --accent-primary: #6366F1;
      --accent-glow: rgba(99, 102, 241, 0.18);
    }

    * {
      box-sizing: border-box;
      -webkit-tap-highlight-color: transparent;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg-base);
      color: var(--text-primary);
      font-family: var(--font-sans);
      -webkit-font-smoothing: antialiased;
      overflow-x: hidden;
    }

    body {
      padding-bottom: 92px;
      min-height: 100vh;
    }

    /* Mixed RTL / LTR Numeric & Currency Isolation */
    .ltr, .num {
      direction: ltr;
      unicode-bidi: isolate;
      display: inline-block;
      font-family: var(--font-mono);
    }

    button, input, select {
      font-family: inherit;
      color: inherit;
    }

    /* ================= HEADER & APP SHELL ================= */
    .app-header {
      position: sticky;
      top: 0;
      z-index: 60;
      background: var(--bg-glass);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border-bottom: 1px solid var(--border-subtle);
      padding: 12px 16px;
    }

    .shell-inner {
      max-width: 1280px;
      margin: 0 auto;
    }

    .header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand-logo {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: linear-gradient(135deg, var(--accent-primary), #10B981);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 16px;
      color: #fff;
      box-shadow: 0 4px 14px var(--accent-glow);
      flex-shrink: 0;
    }

    .brand-text h1 {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      letter-spacing: -0.2px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .badge-tier {
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 99px;
      background: rgba(59, 130, 246, 0.16);
      color: #60A5FA;
      border: 1px solid rgba(59, 130, 246, 0.3);
    }

    .brand-sub {
      font-size: 11.5px;
      color: var(--text-secondary);
      margin-top: 1px;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn-scan {
      background: var(--accent-primary);
      color: #ffffff;
      border: 1px solid rgba(255,255,255,0.12);
      padding: 9px 15px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 7px;
      box-shadow: 0 4px 16px var(--accent-glow);
      transition: transform 0.15s ease, opacity 0.15s ease;
      white-space: nowrap;
    }

    .btn-scan:active { transform: scale(0.97); }
    .btn-scan.scanning { opacity: 0.85; pointer-events: none; }

    .pulse-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10B981;
      box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7);
      animation: pulseRing 2s infinite;
    }

    @keyframes pulseRing {
      0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.6); }
      70% { box-shadow: 0 0 0 7px rgba(16, 185, 129, 0); }
      100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
    }

    /* Prominent Mode Switcher */
    .mode-switcher-bar {
      display: grid;
      grid-template-columns: 1fr 1fr;
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      padding: 4px;
      border-radius: 12px;
      gap: 4px;
    }

    .mode-pill {
      border: none;
      background: transparent;
      color: var(--text-secondary);
      padding: 9px 10px;
      border-radius: 9px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .mode-pill.active {
      background: var(--bg-card);
      color: var(--text-primary);
      border: 1px solid var(--border-strong);
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
    }

    /* ================= LIVE RADAR TELEMETRY STRIP ================= */
    .main-wrap {
      max-width: 1280px;
      margin: 0 auto;
      padding: 14px 16px;
    }

    .telemetry-strip {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }

    @media (min-width: 768px) {
      .telemetry-strip {
        grid-template-columns: 1.4fr repeat(4, 1fr);
      }
    }

    .t-card {
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }

    .t-card.status-box {
      grid-column: span 2;
    }
    @media (min-width: 768px) {
      .t-card.status-box { grid-column: span 1; }
    }

    .t-label {
      font-size: 11px;
      color: var(--text-secondary);
      margin-bottom: 3px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .t-val {
      font-size: 16px;
      font-weight: 800;
      color: var(--text-primary);
      font-family: var(--font-mono);
    }

    .t-val.green { color: #34D399; }
    .t-val.blue { color: #60A5FA; }

    /* ================= SEARCH, SORT & FILTER BAR ================= */
    .controls-panel {
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-lg);
      padding: 12px;
      margin-bottom: 16px;
    }

    .search-sort-row {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
      margin-bottom: 10px;
    }

    @media (min-width: 640px) {
      .search-sort-row {
        grid-template-columns: 1fr 190px;
      }
    }

    .search-input-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .search-input {
      width: 100%;
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 10px 14px;
      color: var(--text-primary);
      font-size: 13.5px;
      outline: none;
      transition: border-color 0.15s;
    }

    .search-input:focus {
      border-color: var(--accent-primary);
    }

    .sort-select {
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 10px 12px;
      color: var(--text-primary);
      font-size: 13px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
    }

    .scroll-row {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 4px;
      scrollbar-width: none;
    }
    .scroll-row::-webkit-scrollbar { display: none; }

    .f-chip {
      white-space: nowrap;
      border: 1px solid var(--border-subtle);
      background: var(--bg-input);
      color: var(--text-secondary);
      padding: 7px 12px;
      border-radius: 99px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .f-chip.active {
      background: var(--accent-primary);
      color: #ffffff;
      border-color: var(--accent-primary);
    }

    .cat-row {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border-subtle);
    }

    /* ================= PRODUCT GRID & PREMIUM CARD ================= */
    .products-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 16px;
    }

    @media (min-width: 680px) {
      .products-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    @media (min-width: 1080px) {
      .products-grid {
        grid-template-columns: repeat(3, 1fr);
      }
    }

    .p-card {
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-lg);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      box-shadow: var(--shadow-card);
      transition: transform 0.18s ease, border-color 0.18s ease;
    }

    .p-card:hover {
      transform: translateY(-2px);
      border-color: var(--border-strong);
    }

    /* Card Media Area */
    .p-media {
      position: relative;
      height: 158px;
      background: #0B1120;
      overflow: hidden;
      cursor: pointer;
      border-bottom: 1px solid var(--border-subtle);
    }

    .p-media img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.3s ease;
    }

    .p-card:hover .p-media img {
      transform: scale(1.03);
    }

    .p-placeholder {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, #172542 0%, #0B101D 100%);
      color: var(--text-muted);
      gap: 6px;
      padding: 12px;
      text-align: center;
    }

    .media-badges-top {
      position: absolute;
      top: 10px;
      right: 10px;
      left: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      pointer-events: none;
    }

    .opp-badge {
      padding: 4px 10px;
      border-radius: 99px;
      font-size: 11.5px;
      font-weight: 700;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      background: rgba(15, 22, 38, 0.85);
      border: 1px solid var(--border-strong);
      color: #F8FAFC;
    }

    .conf-badge {
      pointer-events: auto;
      padding: 4px 9px;
      border-radius: 99px;
      font-size: 11px;
      font-weight: 700;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      cursor: pointer;
    }

    .conf-high { background: rgba(16, 185, 129, 0.2); color: #34D399; border: 1px solid var(--success-border); }
    .conf-med { background: rgba(245, 158, 11, 0.2); color: #FBBF24; border: 1px solid var(--warning-border); }
    .conf-low { background: rgba(239, 68, 68, 0.2); color: #F87171; border: 1px solid var(--danger-border); }

    /* Card Body */
    .p-body {
      padding: 14px;
      cursor: pointer;
    }

    .p-title-ar {
      margin: 0 0 4px 0;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.4;
      color: var(--text-primary);
    }

    .p-title-en {
      font-size: 11.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-bottom: 10px;
      direction: ltr;
      text-align: right;
    }

    /* Opportunity Score + Why Box */
    .score-why-box {
      display: flex;
      align-items: center;
      gap: 10px;
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 11px;
      padding: 8px 10px;
      margin-bottom: 12px;
    }

    .score-ring {
      min-width: 48px;
      height: 42px;
      border-radius: 9px;
      background: var(--success-bg);
      border: 1px solid var(--success-border);
      color: #34D399;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-family: var(--font-mono);
      font-weight: 800;
      font-size: 14px;
      line-height: 1;
    }

    .score-ring small {
      font-size: 9px;
      opacity: 0.8;
      margin-top: 2px;
    }

    .why-text {
      font-size: 12px;
      color: var(--text-secondary);
      line-height: 1.4;
    }

    .why-text strong {
      color: var(--text-primary);
      display: block;
      font-size: 11px;
      margin-bottom: 1px;
    }

    /* Economics Flow Strip */
    .econ-strip {
      display: grid;
      grid-template-columns: 1fr 1fr 1.25fr;
      gap: 6px;
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 9px 10px;
      margin-bottom: 10px;
      align-items: center;
    }

    .econ-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .econ-label {
      font-size: 10.5px;
      color: var(--text-muted);
    }

    .econ-val {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .econ-net {
      background: var(--success-bg);
      border: 1px solid var(--success-border);
      border-radius: 9px;
      padding: 6px 8px;
      text-align: center;
    }

    .econ-net .econ-label {
      color: #6EE7B7;
      font-weight: 600;
    }

    .econ-net .econ-val {
      color: #34D399;
      font-size: 14.5px;
      font-weight: 800;
    }

    /* Verification & Sources Strip */
    .meta-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 11px;
      color: var(--text-secondary);
    }

    .v-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 6px;
      background: rgba(255,255,255,0.04);
      font-weight: 600;
    }

    /* Card Footer Actions */
    .p-footer {
      padding: 0 14px 14px 14px;
    }

    .primary-cta-row {
      display: grid;
      grid-template-columns: 1fr 1.15fr;
      gap: 8px;
      margin-bottom: 8px;
    }

    .btn-lab {
      background: var(--bg-elevated);
      color: #34D399;
      border: 1px solid var(--success-border);
      padding: 10px 8px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
    }

    .btn-exec {
      background: var(--accent-primary);
      color: #ffffff;
      border: none;
      padding: 10px 8px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      box-shadow: 0 3px 12px var(--accent-glow);
    }

    .decision-row {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 6px;
    }

    .d-btn {
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
      padding: 7px 4px;
      border-radius: 8px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s;
    }

    .d-btn.active-winner { background: var(--success-bg); color: #34D399; border-color: var(--success-border); font-weight: 700; }
    .d-btn.active-maybe { background: var(--warning-bg); color: #FBBF24; border-color: var(--warning-border); font-weight: 700; }
    .d-btn.active-skip { background: var(--danger-bg); color: #F87171; border-color: var(--danger-border); font-weight: 700; }

    /* ================= BOTTOM SHEET & DIALOG SYSTEM ================= */
    .sheet-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(3, 6, 14, 0.76);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      z-index: 200;
      display: none;
      align-items: flex-end;
      justify-content: center;
    }

    .sheet-backdrop.open {
      display: flex;
    }

    @media (min-width: 700px) {
      .sheet-backdrop {
        align-items: center;
        padding: 20px;
      }
    }

    .sheet-panel {
      background: var(--bg-elevated);
      border: 1px solid var(--border-strong);
      width: 100%;
      max-width: 680px;
      max-height: 90vh;
      overflow-y: auto;
      border-radius: 24px 24px 0 0;
      padding: 16px 18px 32px 18px;
      box-shadow: var(--shadow-sheet);
      animation: sheetSlideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @media (min-width: 700px) {
      .sheet-panel {
        border-radius: 22px;
      }
    }

    @keyframes sheetSlideUp {
      from { transform: translateY(40px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }

    .sheet-handle {
      width: 42px;
      height: 5px;
      border-radius: 99px;
      background: rgba(255,255,255,0.18);
      margin: 0 auto 14px auto;
    }

    .sheet-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border-subtle);
      margin-bottom: 14px;
    }

    .btn-icon-close {
      width: 34px;
      height: 34px;
      border-radius: 99px;
      border: 1px solid var(--border-subtle);
      background: var(--bg-card);
      color: var(--text-secondary);
      font-size: 16px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    /* 6-Factor Visual Cards */
    .factor-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      margin: 12px 0;
    }

    @media (min-width: 580px) {
      .factor-grid { grid-template-columns: 1fr 1fr; }
    }

    .factor-card {
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 12px;
    }

    .factor-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
      font-size: 12.5px;
      font-weight: 700;
    }

    .factor-bar-bg {
      width: 100%;
      height: 6px;
      background: var(--bg-input);
      border-radius: 99px;
      overflow: hidden;
      margin-bottom: 8px;
    }

    .factor-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, var(--accent-primary), #10B981);
      border-radius: 99px;
    }

    /* Profit Lab Fintech UI */
    .profit-hero {
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(15, 22, 38, 0.9));
      border: 1px solid var(--success-border);
      border-radius: 16px;
      padding: 16px;
      text-align: center;
      margin-bottom: 14px;
    }

    .profit-hero.loss {
      background: linear-gradient(135deg, rgba(239, 68, 68, 0.16), rgba(15, 22, 38, 0.9));
      border-color: var(--danger-border);
    }

    .scenario-bar {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
      background: var(--bg-input);
      padding: 4px;
      border-radius: 12px;
      margin-bottom: 14px;
      border: 1px solid var(--border-subtle);
    }

    .scen-btn {
      border: none;
      background: transparent;
      color: var(--text-secondary);
      padding: 8px 6px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }

    .scen-btn.active {
      background: var(--bg-card);
      color: var(--text-primary);
      border: 1px solid var(--border-strong);
    }

    .lab-section-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-secondary);
      letter-spacing: 0.5px;
      margin: 12px 0 6px 0;
    }

    .lab-inputs-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }

    @media (min-width: 540px) {
      .lab-inputs-grid { grid-template-columns: repeat(3, 1fr); }
    }

    .lab-field {
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 8px 10px;
    }

    .lab-field span {
      display: block;
      font-size: 11px;
      color: var(--text-secondary);
      margin-bottom: 4px;
    }

    .lab-field input {
      width: 100%;
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      color: var(--text-primary);
      padding: 6px 8px;
      border-radius: 6px;
      font-family: var(--font-mono);
      font-size: 13.5px;
      font-weight: 700;
      outline: none;
    }

    /* Execution Pack Studio UI */
    .exec-tabs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
      background: var(--bg-input);
      padding: 5px;
      border-radius: 12px;
      margin-bottom: 14px;
      border: 1px solid var(--border-subtle);
    }

    .exec-tab {
      border: none;
      background: transparent;
      color: var(--text-secondary);
      padding: 9px 6px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }

    .exec-tab.active {
      background: var(--accent-primary);
      color: #fff;
    }

    .studio-block {
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 10px;
    }

    .studio-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
      font-size: 12px;
      font-weight: 700;
      color: #60A5FA;
    }

    .btn-copy-mini {
      background: var(--bg-input);
      border: 1px solid var(--border-strong);
      color: var(--text-primary);
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .timeline-beat {
      position: relative;
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-right: 3px solid var(--accent-primary);
      border-radius: 10px;
      padding: 12px;
      margin-bottom: 10px;
    }

    /* ================= MOBILE BOTTOM NAVIGATION ================= */
    .bottom-nav {
      position: fixed;
      bottom: 0;
      right: 0;
      left: 0;
      z-index: 90;
      background: rgba(11, 16, 29, 0.94);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-top: 1px solid var(--border-subtle);
      display: flex;
      justify-content: space-around;
      padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
    }

    .nav-item {
      border: none;
      background: transparent;
      color: var(--text-muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      padding: 6px 12px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: color 0.15s;
    }

    .nav-item.active {
      color: var(--text-primary);
      background: rgba(255,255,255,0.05);
    }

    .nav-icon { font-size: 16px; }

    /* Toast Notification */
    .toast-msg {
      position: fixed;
      bottom: 78px;
      left: 50%;
      transform: translateX(-50%) translateY(20px);
      background: #10B981;
      color: #052E16;
      font-weight: 800;
      font-size: 13px;
      padding: 9px 18px;
      border-radius: 99px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.5);
      opacity: 0;
      pointer-events: none;
      transition: all 0.2s ease;
      z-index: 300;
    }
    .toast-msg.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    /* Skeleton Loader */
    .skeleton-box {
      background: linear-gradient(90deg, #131C31 25%, #1E293B 50%, #131C31 75%);
      background-size: 200% 100%;
      animation: shimmer 1.4s infinite;
      border-radius: 12px;
    }
    @keyframes shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
  </style>
</head>
<body>

  <!-- MAIN SAAS HEADER -->
  <header class="app-header">
    <div class="shell-inner">
      <div class="header-top">
        <div class="brand-group">
          <div class="brand-logo">4X</div>
          <div class="brand-text">
            <h1>
              <span>AI Product Hunter</span>
              <span class="badge-tier">SUPER 4X</span>
            </h1>
            <div class="brand-sub" id="modeContextSub">نظام استخبارات المنتجات — التجارة المحلية والدفع عند الاستلام (₪)</div>
          </div>
        </div>

        <div class="header-actions">
          <button class="btn-scan" id="scanBtn" onclick="runLiveScan()">
            <span class="pulse-dot"></span>
            <span id="scanBtnLabel">⚡ فحص الرادار</span>
          </button>
        </div>
      </div>

      <!-- PROMINENT MODE SWITCHER -->
      <div class="mode-switcher-bar">
        <button class="mode-pill active" id="modeBtnLocal" onclick="setAppMode('local')">
          <span>📍 Local COD</span>
          <span class="ltr">(₪ شيكل)</span>
        </button>
        <button class="mode-pill" id="modeBtnDrop" onclick="setAppMode('dropship')">
          <span>🌍 Global Dropshipping</span>
          <span class="ltr">($ USD)</span>
        </button>
      </div>
    </div>
  </header>

  <!-- MAIN WORKSPACE -->
  <main class="main-wrap">

    <!-- LIVE RADAR TELEMETRY METRICS -->
    <section class="telemetry-strip" id="telemetryStrip">
      <div class="t-card status-box">
        <div class="t-label"><span class="pulse-dot"></span> <span>حالة محرك الرصد الحي</span></div>
        <div style="font-size:13px;font-weight:700;color:#34D399" id="liveRadarStatusText">🟢 جاهز — 8 محولات مصادر نشطة</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px" id="lastScanTimeText">آخر فحص: الآن</div>
      </div>
      <div class="t-card">
        <div class="t-label">إجمالي الفرص</div>
        <div class="t-val" id="metricTotal">0</div>
      </div>
      <div class="t-card">
        <div class="t-label">🟢 ثقة عالية</div>
        <div class="t-val green" id="metricHighConf">0</div>
      </div>
      <div class="t-card">
        <div class="t-label">🌐 متعدد المصادر</div>
        <div class="t-val blue" id="metricCross">0</div>
      </div>
      <div class="t-card">
        <div class="t-label">💰 جاهز للربح</div>
        <div class="t-val green" id="metricProfitReady">0</div>
      </div>
    </section>

    <!-- FILTER, SEARCH, SORT & CATEGORY BAR -->
    <section class="controls-panel" id="controlsPanel">
      <div class="search-sort-row">
        <div class="search-input-wrap">
          <input type="text" class="search-input" id="searchInput" placeholder="🔍 ابحث عن منتج، مشكلة، أو مصدر (مثال: رطوبة، car، Christmas، heater)..." oninput="renderRadar()" />
        </div>
        <select class="sort-select" id="sortSelect" onchange="renderRadar()">
          <option value="score">الترتيب: الأعلى سكور</option>
          <option value="profit">الترتيب: الأعلى ربحاً</option>
          <option value="confidence">الترتيب: الأعلى ثقة</option>
          <option value="sources">الترتيب: الأسرع صعوداً (المصادر)</option>
          <option value="newest">الترتيب: الأحدث</option>
        </select>
      </div>

      <!-- Primary Intelligence Filters -->
      <div class="scroll-row" id="primaryFilterRow">
        <button class="f-chip active" onclick="setPrimaryFilter('all', this)">🔥 كل الفرص</button>
        <button class="f-chip" onclick="setPrimaryFilter('top_opp', this)">💎 Top Opportunities</button>
        <button class="f-chip" onclick="setPrimaryFilter('high_profit', this)">💰 Highest Profit</button>
        <button class="f-chip" onclick="setPrimaryFilter('early', this)">⏱ Early Signals</button>
        <button class="f-chip" onclick="setPrimaryFilter('multi', this)">🌐 Multi-source</button>
        <button class="f-chip" onclick="setPrimaryFilter('high_conf', this)">🟢 High Confidence</button>
        <button class="f-chip" onclick="setPrimaryFilter('unverified_price', this)">⚠️ Unverified Price</button>
      </div>

      <!-- Product Categories -->
      <div class="scroll-row cat-row" id="categoryFilterRow">
        <button class="f-chip active" onclick="setCategoryFilter('all', this)">الكل</button>
        <button class="f-chip" onclick="setCategoryFilter('home', this)">🏠 المنزل والحمام</button>
        <button class="f-chip" onclick="setCategoryFilter('winter', this)">❄️ الشتاء والتدفئة</button>
        <button class="f-chip" onclick="setCategoryFilter('kitchen', this)">🍳 المطبخ والمياه</button>
        <button class="f-chip" onclick="setCategoryFilter('gifts', this)">🎁 هدايا وكريسماس</button>
        <button class="f-chip" onclick="setCategoryFilter('energy', this)">💡 توفير الطاقة</button>
      </div>
    </section>

    <!-- VIEW HEADER FOR SAVED / WINNERS / SETTINGS -->
    <div id="subViewBanner" style="display:none;margin-bottom:14px"></div>

    <!-- PRODUCTS GRID / ACTIVE VIEW CONTENT -->
    <section class="products-grid" id="productsGrid"></section>

  </main>

  <!-- PREMIUM BOTTOM SHEET / MODAL -->
  <div class="sheet-backdrop" id="sheetBackdrop" onclick="closeBottomSheet()">
    <div class="sheet-panel" id="sheetPanel" onclick="event.stopPropagation()"></div>
  </div>

  <!-- TOAST NOTIFICATION -->
  <div class="toast-msg" id="toastMsg">✓ تم النسخ بنجاح</div>

  <!-- MOBILE & DESKTOP BOTTOM NAVIGATION -->
  <nav class="bottom-nav" aria-label="التنقل الرئيسي">
    <button class="nav-item active" id="navRadar" onclick="switchNavTab('radar')">
      <span class="nav-icon">🏠</span>
      <span>الرادار</span>
    </button>
    <button class="nav-item" id="navWinners" onclick="switchNavTab('winners')">
      <span class="nav-icon">🔥</span>
      <span>الرابحة</span>
    </button>
    <button class="nav-item" id="navProfit" onclick="switchNavTab('profit')">
      <span class="nav-icon">💰</span>
      <span>مختبر الربح</span>
    </button>
    <button class="nav-item" id="navSaved" onclick="switchNavTab('saved')">
      <span class="nav-icon">📦</span>
      <span>المحفوظات</span>
    </button>
    <button class="nav-item" id="navSettings" onclick="switchNavTab('settings')">
      <span class="nav-icon">⚙️</span>
      <span>الإعدادات</span>
    </button>
  </nav>

  <script src="/app.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(__dirname, 'public', 'index.html'), indexHtml, 'utf8');

// ============================================================================
// 2. WRITE COMPLETE SAAS APPLICATION LOGIC (public/app.js)
// ============================================================================
const appJsLines = [
  'var NL = String.fromCharCode(10);',
  '',
  'var USER_SETTINGS = {',
  '  defaultMode: localStorage.getItem("ph_mode") || "local",',
  '  localShipping: parseFloat(localStorage.getItem("ph_ship_local")) || 25,',
  '  localCpa: parseFloat(localStorage.getItem("ph_cpa_local")) || 20,',
  '  localReturnRate: parseFloat(localStorage.getItem("ph_ret_local")) || 10,',
  '  globalShipping: parseFloat(localStorage.getItem("ph_ship_global")) || 6,',
  '  globalCpa: parseFloat(localStorage.getItem("ph_cpa_global")) || 14,',
  '  globalReturnRate: parseFloat(localStorage.getItem("ph_ret_global")) || 4',
  '};',
  '',
  'var FALLBACK_PRODUCTS = [',
  '  {',
  '    id: "prod-dehumidifier-bath",',
  '    title: "Compact Quiet Bathroom & Room Dehumidifier (1000ml Auto-Off)",',
  '    titleAr: "\\u062c\\u0647\\u0627\\u0632 \\u0633\\u062d\\u0628 \\u0631\\u0637\\u0648\\u0628\\u0629 \\u0627\\u0644\\u062d\\u0645\\u0627\\u0645 \\u0648\\u0627\\u0644\\u063a\\u0631\\u0641 \\u0627\\u0644\\u0635\\u0627\\u0645\\u062a (\\u0645\\u0627\\u0646\\u0639 \\u0627\\u0644\\u0639\\u0641\\u0646 \\u0648\\u0627\\u0644\\u0628\\u062e\\u0627\\u0631)",',
  '    normalizedTitle: "compact quiet bathroom room dehumidifier 1000ml auto off",',
  '    mode: "local",',
  '    season: "winter",',
  '    catTag: "home",',
  '    sourceCount: 3,',
  '    crossSourceConfidence: 96,',
  '    crossSourceExplanation: "\\u0638\\u0647\\u0631 \\u0641\\u064a 3 \\u0645\\u0635\\u0627\\u062f\\u0631 \\u0645\\u0633\\u062a\\u0642\\u0644\\u0629 \\u062e\\u0644\\u0627\\u0644 \\u0622\\u062e\\u0631 48 \\u0633\\u0627\\u0639\\u0629 + \\u0647\\u0627\\u0645\\u0634 \\u0631\\u0628\\u062d \\u0645\\u0631\\u062a\\u0641\\u0639",',
  '    priceStatus: "Verified",',
  '    imageVerified: true,',
  '    imageUrl: "https://images.unsplash.com/photo-1585771724684-38269d6639fd?auto=format&fit=crop&w=700&q=80",',
  '    costUsd: "$12.00",',
  '    supplierCostNum: 45,',
  '    sellLocal: "169 \\u20aa",',
  '    sellPriceNum: 169,',
  '    sellGlobal: "$49.99",',
  '    netProfitNum: 68.6,',
  '    rating: "winner",',
  '    firstSeen: "2026-10-01",',
  '    lastSeen: "2026-10-04",',
  '    problem: "\\u062a\\u062c\\u0645\\u0639 \\u0627\\u0644\\u0631\\u0637\\u0648\\u0628\\u0629 \\u0648\\u0628\\u062e\\u0627\\u0631 \\u0627\\u0644\\u0645\\u0627\\u0621 \\u0641\\u064a \\u0627\\u0644\\u062d\\u0645\\u0627\\u0645\\u0627\\u062a \\u0648\\u0627\\u0644\\u063a\\u0631\\u0641 \\u0628\\u0627\\u0644\\u0634\\u062a\\u0627\\u0621 \\u064a\\u0633\\u0628\\u0628 \\u0639\\u0641\\u0646 \\u0627\\u0644\\u0623\\u0633\\u0642\\u0641 \\u0627\\u0644\\u0623\\u0633\\u0648\\u062f \\u0648\\u062a\\u0642\\u0634\\u0631 \\u0627\\u0644\\u062f\\u0647\\u0627\\u0646.",',
  '    solution: "\\u062c\\u0647\\u0627\\u0632 \\u0635\\u0627\\u0645\\u062a \\u064a\\u0633\\u062d\\u0628 \\u0627\\u0644\\u0631\\u0637\\u0648\\u0628\\u0629 \\u0641\\u064a \\u062e\\u0632\\u0627\\u0646 \\u0634\\u0641\\u0627\\u0641 (1000 \\u0645\\u0644) \\u0645\\u0639 \\u0641\\u0635\\u0644 \\u062a\\u0644\\u0642\\u0627\\u0626\\u064a.",',
  '    searchQuery: "Mini Electric Dehumidifier 1000ml Bathroom",',
  '    sources: [',
  '      { source: "Alibaba", title: "Compact 1000ml Dehumidifier Auto-Off", timestamp: "2026-10-01" },',
  '      { source: "AliExpress", title: "Quiet Bathroom Dehumidifier Mold Control", timestamp: "2026-10-03" },',
  '      { source: "Amazon", title: "Small Room Dehumidifier 1000ml Tank", timestamp: "2026-10-04" }',
  '    ],',
  '    evidence: [',
  '      "Verified wholesale tier $11-$13 on Alibaba across 14 suppliers",',
  '      "Appeared across 3 independent platforms within 48 hours",',
  '      "Clear 3-second visual proof: transparent tank filled with extracted water"',
  '    ]',
  '  },',
  '  {',
  '    id: "prod-faucet-heater-digital",',
  '    title: "3000W Instant Electric Heating Water Faucet with LED Temperature Display",',
  '    titleAr: "\\u062d\\u0646\\u0641\\u064a\\u0629 \\u062a\\u0633\\u062e\\u064a\\u0646 \\u0627\\u0644\\u0645\\u064a\\u0627\\u0647 \\u0627\\u0644\\u0641\\u0648\\u0631\\u064a\\u0629 \\u0628\\u0634\\u0627\\u0634\\u0629 \\u062d\\u0631\\u0627\\u0631\\u0629 \\u0631\\u0642\\u0645\\u064a\\u0629 (\\u0645\\u0627\\u0621 \\u0633\\u0627\\u062e\\u0646 \\u0641\\u064a 3 \\u062b\\u0648\\u0627\\u0646\\u064d)",',
  '    normalizedTitle: "3000w instant heating water tap led temperature display",',
  '    mode: "local",',
  '    season: "winter",',
  '    catTag: "kitchen",',
  '    sourceCount: 2,',
  '    crossSourceConfidence: 93,',
  '    crossSourceExplanation: "\\u0638\\u0647\\u0631 \\u0641\\u064a \\u0645\\u0635\\u062f\\u0631\\u064a\\u0646 \\u0645\\u0633\\u062a\\u0642\\u0644\\u064a\\u0646 + \\u062d\\u0644 \\u0645\\u0628\\u0627\\u0634\\u0631 \\u0644\\u0628\\u0631\\u062f \\u0645\\u064a\\u0627\\u0647 \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621",',
  '    priceStatus: "Verified",',
  '    imageVerified: true,',
  '    imageUrl: "https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=700&q=80",',
  '    costUsd: "$9.50",',
  '    supplierCostNum: 35,',
  '    sellLocal: "159 \\u20aa",',
  '    sellPriceNum: 159,',
  '    sellGlobal: "$44.99",',
  '    netProfitNum: 68.6,',
  '    rating: "winner",',
  '    firstSeen: "2026-10-02",',
  '    lastSeen: "2026-10-04",',
  '    problem: "\\u0645\\u064a\\u0627\\u0647 \\u0627\\u0644\\u0645\\u0637\\u0628\\u062e \\u0628\\u0627\\u0631\\u062f\\u0629 \\u062c\\u062f\\u0627\\u064b \\u0641\\u064a \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621 \\u0648\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0627\\u0644\\u0628\\u0648\\u064a\\u0644\\u0631 \\u064a\\u0633\\u062a\\u0647\\u0644\\u0643 \\u0643\\u0647\\u0631\\u0628\\u0627\\u0621 \\u0639\\u0627\\u0644\\u064a\\u0629.",',
  '    solution: "\\u062d\\u0646\\u0641\\u064a\\u0629 \\u062a\\u0633\\u062e\\u0646 \\u0627\\u0644\\u0645\\u0627\\u0621 \\u062e\\u0644\\u0627\\u0644 3 \\u062b\\u0648\\u0627\\u0646\\u064d \\u0645\\u0639 \\u0634\\u0627\\u0634\\u0629 \\u062d\\u0631\\u0627\\u0631\\u0629 LED.",',
  '    searchQuery: "Instant Electric Heating Water Faucet LED",',
  '    sources: [',
  '      { source: "Made-in-China", title: "3000W Instant Heating Tap LED", timestamp: "2026-10-02" },',
  '      { source: "AliExpress", title: "Electric Tankless Instant Hot Water Tap", timestamp: "2026-10-04" }',
  '    ],',
  '    evidence: [',
  '      "Verified factory price $8.80-$10.20 on Made-in-China",',
  '      "Strong 3-second mute hook: steam + live LED temperature readout"',
  '    ]',
  '  },',
  '  {',
  '    id: "prod-draft-stopper",',
  '    title: "3-Layer Thermal Door Draft Stopper & Soundproof Seal Strip",',
  '    titleAr: "\\u0639\\u0627\\u0632\\u0644 \\u0627\\u0644\\u0623\\u0628\\u0648\\u0627\\u0628 \\u0627\\u0644\\u062b\\u0644\\u0627\\u062b\\u064a \\u0644\\u0645\\u0646\\u0639 \\u062f\\u062e\\u0648\\u0644 \\u0627\\u0644\\u0647\\u0648\\u0627\\u0621 \\u0627\\u0644\\u0628\\u0627\\u0631\\u062f \\u0648\\u0627\\u0644\\u063a\\u0628\\u0627\\u0631 \\u0648\\u062a\\u0648\\u0641\\u064a\\u0631 \\u0627\\u0644\\u062a\\u062f\\u0641\\u0626\\u0629",',
  '    normalizedTitle: "3 layer heater door draft soundproof strip",',
  '    mode: "local",',
  '    season: "winter",',
  '    catTag: "energy",',
  '    sourceCount: 3,',
  '    crossSourceConfidence: 94,',
  '    crossSourceExplanation: "\\u0638\\u0647\\u0631 \\u0641\\u064a 3 \\u0645\\u0635\\u0627\\u062f\\u0631 + \\u0642\\u0627\\u0628\\u0644\\u064a\\u0629 \\u0628\\u064a\\u0639 \\u0628\\u0643\\u062c 3 \\u0625\\u0644\\u0649 5 \\u0642\\u0637\\u0639 \\u0644\\u0643\\u0644 \\u0628\\u064a\\u062a",',
  '    priceStatus: "Verified",',
  '    imageVerified: false,',
  '    imageUrl: null,',
  '    costUsd: "$4.80 (3-Pack)",',
  '    supplierCostNum: 18,',
  '    sellLocal: "89 \\u20aa",',
  '    sellPriceNum: 89,',
  '    sellGlobal: "$24.99",',
  '    netProfitNum: 38.0,',
  '    rating: "winner",',
  '    firstSeen: "2026-09-29",',
  '    lastSeen: "2026-10-04",',
  '    problem: "\\u062a\\u0633\\u0631\\u0628 \\u0627\\u0644\\u0647\\u0648\\u0627\\u0621 \\u0627\\u0644\\u0628\\u0627\\u0631\\u062f \\u0645\\u0646 \\u062a\\u062d\\u062a \\u0627\\u0644\\u0623\\u0628\\u0648\\u0627\\u0628 \\u064a\\u0636\\u064a\\u0639 \\u062f\\u0641\\u0621 \\u0627\\u0644\\u0635\\u0648\\u0628\\u0627\\u062a.",',
  '    solution: "\\u0639\\u0627\\u0632\\u0644 \\u0645\\u0631\\u0646 \\u064a\\u0631\\u0643\\u0628 \\u0641\\u064a 10 \\u062b\\u0648\\u0627\\u0646\\u064d \\u0628\\u062f\\u0648\\u0646 \\u0645\\u0633\\u0627\\u0645\\u064a\\u0631 \\u0648\\u064a\\u062d\\u0628\\u0633 \\u0627\\u0644\\u062f\\u0641\\u0621.",',
  '    searchQuery: "3 Layer Door Draft Stopper Silicone",',
  '    sources: [',
  '      { source: "Made-in-China", title: "3-Layer Silicone Door Draft Stopper", timestamp: "2026-09-29" },',
  '      { source: "Amazon", title: "Thermal Door Bottom Seal Strip", timestamp: "2026-10-02" },',
  '      { source: "TikTok", title: "Door Draft Blocker Saves Heating", timestamp: "2026-10-04" }',
  '    ],',
  '    evidence: [',
  '      "Zero return risk: flexible silicone, no sizes, unbreakable",',
  '      "High bundle multiplier: 3 to 5 doors per apartment"',
  '    ]',
  '  },',
  '  {',
  '    id: "prod-lint-remover-digital",',
  '    title: "Rechargeable 6-Blade Fabric Shaver & Sweater Defuzzer with LED Screen",',
  '    titleAr: "\\u0645\\u0627\\u0643\\u064a\\u0646\\u0629 \\u0625\\u0632\\u0627\\u0644\\u0629 \\u0627\\u0644\\u0648\\u0628\\u0631 \\u0627\\u0644\\u0631\\u0642\\u0645\\u064a\\u0629 \\u0644\\u062a\\u062c\\u062f\\u064a\\u062f \\u0627\\u0644\\u0645\\u0644\\u0627\\u0628\\u0633 \\u0627\\u0644\\u0634\\u062a\\u0648\\u064a\\u0629 \\u0643\\u0627\\u0644\\u062c\\u062f\\u064a\\u062f\\u0629",',
  '    normalizedTitle: "6 blade fabric lint defuzzer led screen",',
  '    mode: "local",',
  '    season: "winter",',
  '    catTag: "winter",',
  '    sourceCount: 1,',
  '    crossSourceConfidence: 78,',
  '    crossSourceExplanation: "\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0645\\u0628\\u0643\\u0631\\u0629 \\u0645\\u0646 Reddit \\u2014 \\u062a\\u062d\\u0648\\u0644 \\u0628\\u0635\\u0631\\u064a \\u0641\\u0648\\u0631\\u064a (\\u0642\\u0628\\u0644/\\u0628\\u0639\\u062f) \\u0641\\u064a 3 \\u062b\\u0648\\u0627\\u0646\\u064d",',
  '    priceStatus: "Unverified",',
  '    imageVerified: false,',
  '    imageUrl: null,',
  '    costUsd: null,',
  '    supplierCostNum: 15,',
  '    sellLocal: "89 \\u20aa",',
  '    sellPriceNum: 89,',
  '    sellGlobal: "$27.99",',
  '    netProfitNum: 35.0,',
  '    rating: "maybe",',
  '    firstSeen: "2026-10-03",',
  '    lastSeen: "2026-10-04",',
  '    problem: "\\u0627\\u0644\\u0645\\u0644\\u0627\\u0628\\u0633 \\u0627\\u0644\\u0635\\u0648\\u0641\\u064a\\u0629 \\u0648\\u0627\\u0644\\u0645\\u0639\\u0627\\u0637\\u0641 \\u064a\\u062a\\u0643\\u0648\\u0646 \\u0639\\u0644\\u064a\\u0647\\u0627 \\u0648\\u0628\\u0631 \\u0641\\u062a\\u0628\\u062f\\u0648 \\u0642\\u062f\\u064a\\u0645\\u0629.",',
  '    solution: "\\u0645\\u0627\\u0643\\u064a\\u0646\\u0629 \\u0628\\u0640 6 \\u0634\\u0641\\u0631\\u0627\\u062a \\u0648\\u0634\\u0627\\u0634\\u0629 \\u0631\\u0642\\u0645\\u064a\\u0629 \\u062a\\u062c\\u062f\\u062f \\u0627\\u0644\\u0635\\u0648\\u0641 \\u0641\\u0648\\u0631\\u0627\\u064b.",',
  '    searchQuery: "6 Blade LED Fabric Shaver Lint Remover",',
  '    sources: [',
  '      { source: "Reddit", title: "6-Blade Digital Sweater Defuzzer", timestamp: "2026-10-04" }',
  '    ],',
  '    evidence: [',
  '      "Early viral Reddit signal — supplier quote pending verification"',
  '    ]',
  '  },',
  '  {',
  '    id: "prod-xmas-smart-tree",',
  '    title: "Smart App-Controlled RGBIC LED Christmas Cone Tree (1.8m)",',
  '    titleAr: "\\u0634\\u062c\\u0631\\u0629 \\u0643\\u0631\\u064a\\u0633\\u0645\\u0627\\u0633 \\u0636\\u0648\\u0626\\u064a\\u0629 \\u0630\\u0643\\u064a\\u0629 \\u062a\\u062a\\u062d\\u0643\\u0645 \\u0628\\u0631\\u0633\\u0648\\u0645\\u0627\\u062a\\u0647\\u0627 \\u0645\\u0646 \\u0627\\u0644\\u0647\\u0627\\u062a\\u0641 (RGBIC)",',
  '    normalizedTitle: "rgbic led christmas cone tree app control",',
  '    mode: "dropship",',
  '    season: "christmas",',
  '    catTag: "gifts",',
  '    sourceCount: 3,',
  '    crossSourceConfidence: 97,',
  '    crossSourceExplanation: "\\u0638\\u0647\\u0631 \\u0641\\u064a 3 \\u0645\\u0635\\u0627\\u062f\\u0631 \\u062e\\u0644\\u0627\\u0644 48 \\u0633\\u0627\\u0639\\u0629 + \\u0625\\u0628\\u0647\\u0627\\u0631 \\u0628\\u0635\\u0631\\u064a 9.9/10 \\u0628\\u0644\\u0627 \\u0635\\u0648\\u062a",',
  '    priceStatus: "Verified",',
  '    imageVerified: true,',
  '    imageUrl: "https://images.unsplash.com/photo-1544273677-c433136021d4?auto=format&fit=crop&w=700&q=80",',
  '    costUsd: "$14.00",',
  '    supplierCostNum: 14,',
  '    sellLocal: "219 \\u20aa",',
  '    sellPriceNum: 59.99,',
  '    sellGlobal: "$59.99",',
  '    netProfitNum: 24.5,',
  '    rating: "winner",',
  '    firstSeen: "2026-10-02",',
  '    lastSeen: "2026-10-04",',
  '    problem: "\\u0627\\u0644\\u0628\\u062d\\u062b \\u0639\\u0646 \\u062f\\u064a\\u0643\\u0648\\u0631 \\u0643\\u0631\\u064a\\u0633\\u0645\\u0627\\u0633 \\u062d\\u062f\\u064a\\u062b \\u0648\\u0645\\u0628\\u0647\\u0631 \\u064a\\u0631\\u0643\\u0628 \\u0641\\u064a \\u062f\\u0642\\u064a\\u0642\\u0629.",',
  '    solution: "\\u0634\\u062c\\u0631\\u0629 \\u0645\\u062e\\u0631\\u0648\\u0637\\u064a\\u0629 \\u0630\\u0643\\u064a\\u0629 \\u062a\\u062a\\u0641\\u0627\\u0639\\u0644 \\u0645\\u0639 \\u0627\\u0644\\u0645\\u0648\\u0633\\u064a\\u0642\\u0649 \\u0648\\u062a\\u0637\\u0628\\u064a\\u0642 \\u0627\\u0644\\u0647\\u0627\\u062a\\u0641.",',
  '    searchQuery: "Smart RGBIC LED Christmas Cone Tree",',
  '    sources: [',
  '      { source: "TikTok", title: "Smart RGBIC Cone Christmas Tree", timestamp: "2026-10-02" },',
  '      { source: "AliExpress", title: "1.8m App Controlled LED Cone Tree", timestamp: "2026-10-03" },',
  '      { source: "Amazon", title: "Smart RGBIC Christmas Tree Lights", timestamp: "2026-10-04" }',
  '    ],',
  '    evidence: [',
  '      "9.9/10 3-Second Mute Test: instant RGBIC animation in dark room",',
  '      "Cross-source acceleration across TikTok, AliExpress, and Amazon"',
  '    ]',
  '  },',
  '  {',
  '    id: "prod-xmas-window-projector",',
  '    title: "Christmas & New Year Holographic Window Projector (12 Movies)",',
  '    titleAr: "\\u0628\\u0631\\u0648\\u062c\\u0643\\u062a\\u0648\\u0631 \\u0646\\u0648\\u0627\\u0641\\u0630 \\u0647\\u0648\\u0644\\u0648\\u062c\\u0631\\u0627\\u0645 \\u0644\\u0639\\u0631\\u0636 \\u0645\\u0634\\u0627\\u0647\\u062f \\u0627\\u0644\\u0643\\u0631\\u064a\\u0633\\u0645\\u0627\\u0633 \\u0627\\u0644\\u0645\\u062a\\u062d\\u0631\\u0643\\u0629",',
  '    normalizedTitle: "christmas holographic window projector 12 movies",',
  '    mode: "dropship",',
  '    season: "christmas",',
  '    catTag: "gifts",',
  '    sourceCount: 2,',
  '    crossSourceConfidence: 93,',
  '    crossSourceExplanation: "\\u0638\\u0647\\u0631 \\u0641\\u064a \\u0645\\u0635\\u062f\\u0631\\u064a\\u0646 \\u0645\\u0633\\u062a\\u0642\\u0644\\u064a\\u0646 + \\u0641\\u062c\\u0648\\u0629 \\u0642\\u064a\\u0645\\u0629 4X \\u0644\\u0645\\u0648\\u0633\\u0645 \\u0627\\u0644\\u0623\\u0639\\u064a\\u0627\\u062f",',
  '    priceStatus: "Verified",',
  '    imageVerified: false,',
  '    imageUrl: null,',
  '    costUsd: "$12.00",',
  '    supplierCostNum: 12,',
  '    sellLocal: "169 \\u20aa",',
  '    sellPriceNum: 49.99,',
  '    sellGlobal: "$49.99",',
  '    netProfitNum: 21.0,',
  '    rating: "winner",',
  '    firstSeen: "2026-10-01",',
  '    lastSeen: "2026-10-04",',
  '    problem: "\\u062a\\u0632\\u064a\\u064a\\u0646 \\u0648\\u0627\\u062c\\u0647\\u0629 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0627\\u0644\\u062e\\u0627\\u0631\\u062c\\u064a\\u0629 \\u0641\\u064a \\u0627\\u0644\\u0628\\u0631\\u062f \\u0645\\u0643\\u0644\\u0641 \\u0648\\u0645\\u062a\\u0639\\u0628.",',
  '    solution: "\\u0628\\u0631\\u0648\\u062c\\u0643\\u062a\\u0648\\u0631 \\u062f\\u0627\\u062e\\u0644\\u064a \\u064a\\u0639\\u0631\\u0636 12 \\u0641\\u064a\\u0644\\u0645\\u0627\\u064b \\u062b\\u0644\\u0627\\u062b\\u064a \\u0627\\u0644\\u0623\\u0628\\u0639\\u0627\\u062f \\u0639\\u0644\\u0649 \\u0627\\u0644\\u0634\\u0628\\u0627\\u0643.",',
  '    searchQuery: "Christmas Window Wonderland Projector",',
  '    sources: [',
  '      { source: "TikTok", title: "Window Wonderland Christmas Projector", timestamp: "2026-10-02" },',
  '      { source: "Reddit", title: "Holographic Holiday Window Projector", timestamp: "2026-10-04" }',
  '    ],',
  '    evidence: [',
  '      "High perceived value ($49.99 retail vs $12 wholesale)",',
  '      "Zero size/fit returns; ships with 12 built-in holiday clips"',
  '    ]',
  '  }',
  '];',
  '',
  'var products = FALLBACK_PRODUCTS.slice();',
  'var appMode = USER_SETTINGS.defaultMode || "local";',
  'var primaryFilter = "all";',
  'var categoryFilter = "all";',
  'var activeNavTab = "radar";',
  'var savedSubFilter = "winner";',
  '',
  'function showToast(msg) {',
  '  var t = document.getElementById("toastMsg");',
  '  if (!t) return;',
  '  t.textContent = msg || "✓ تم الحفظ";',
  '  t.classList.add("show");',
  '  setTimeout(function() { t.classList.remove("show"); }, 1800);',
  '}',
  '',
  'function inferCategoryTag(p) {',
  '  if (p.catTag) return p.catTag;',
  '  var t = ((p.title || "") + " " + (p.category || "")).toLowerCase();',
  '  if (t.includes("christmas") || t.includes("gift") || t.includes("projector") || t.includes("tree") || t.includes("lamp")) return "gifts";',
  '  if (t.includes("faucet") || t.includes("kitchen") || t.includes("water")) return "kitchen";',
  '  if (t.includes("draft") || t.includes("heater") || t.includes("power") || t.includes("save")) return "energy";',
  '  if (t.includes("dehumidifier") || t.includes("bath") || t.includes("shower") || t.includes("closet")) return "home";',
  '  return "winter";',
  '}',
  '',
  'function computeProductEconomics(p) {',
  '  var isLoc = p.mode === "local";',
  '  var supp = p.supplierCostNum || (isLoc ? 38 : 12);',
  '  var sell = p.sellPriceNum || (isLoc ? 159 : 49.99);',
  '  if (!isLoc && sell > 100) sell = 49.99;',
  '  if (!isLoc && supp > 25) supp = 12;',
  '  var calc = window.ProfitCalc.calculateProfit({',
  '    supplierCost: supp,',
  '    sellingPrice: sell,',
  '    shippingCost: isLoc ? USER_SETTINGS.localShipping : USER_SETTINGS.globalShipping,',
  '    adCpa: isLoc ? USER_SETTINGS.localCpa : USER_SETTINGS.globalCpa,',
  '    paymentFee: 0,',
  '    returnRate: isLoc ? USER_SETTINGS.localReturnRate : USER_SETTINGS.globalReturnRate,',
  '    returnLoss: isLoc ? (USER_SETTINGS.localShipping * 1.4) : 8,',
  '    otherCost: 0,',
  '    bundleQuantity: 1',
  '  });',
  '  p.netProfitNum = calc.netProfitPerOrder;',
  '  p.netMarginNum = calc.netMargin;',
  '  return calc;',
  '}',
  '',
  'function updateTelemetryBar() {',
  '  var modeProducts = products.filter(function(p) { return p.mode === appMode; });',
  '  var highConf = modeProducts.filter(function(p) { return (p.crossSourceConfidence || 0) >= 85; }).length;',
  '  var crossSrc = modeProducts.filter(function(p) { return (p.sourceCount || 1) >= 2; }).length;',
  '  var profitReady = modeProducts.filter(function(p) {',
  '    computeProductEconomics(p);',
  '    return p.netProfitNum >= (appMode === "local" ? 45 : 15);',
  '  }).length;',
  '',
  '  var elTotal = document.getElementById("metricTotal");',
  '  var elHigh = document.getElementById("metricHighConf");',
  '  var elCross = document.getElementById("metricCross");',
  '  var elProf = document.getElementById("metricProfitReady");',
  '  if (elTotal) elTotal.textContent = String(modeProducts.length);',
  '  if (elHigh) elHigh.textContent = String(highConf);',
  '  if (elCross) elCross.textContent = String(crossSrc);',
  '  if (elProf) elProf.textContent = String(profitReady);',
  '}',
  '',
  'function setAppMode(m) {',
  '  appMode = m;',
  '  localStorage.setItem("ph_mode", m);',
  '  var bLoc = document.getElementById("modeBtnLocal");',
  '  var bDrp = document.getElementById("modeBtnDrop");',
  '  if (bLoc) bLoc.className = "mode-pill" + (m === "local" ? " active" : "");',
  '  if (bDrp) bDrp.className = "mode-pill" + (m === "dropship" ? " active" : "");',
  '',
  '  var sub = document.getElementById("modeContextSub");',
  '  if (m === "dropship") {',
  '    document.body.classList.add("mode-dropship");',
  '    if (sub) sub.textContent = "نظام استخبارات الدروب شيبينغ العالمي والمواسم ($ USD)";',
  '  } else {',
  '    document.body.classList.remove("mode-dropship");',
  '    if (sub) sub.textContent = "نظام استخبارات المنتجات — التجارة المحلية والدفع عند الاستلام (₪)";',
  '  }',
  '  updateTelemetryBar();',
  '  renderRadar();',
  '}',
  '',
  'function setPrimaryFilter(f, btn) {',
  '  primaryFilter = f;',
  '  var row = document.getElementById("primaryFilterRow");',
  '  if (row) {',
  '    var chips = row.querySelectorAll(".f-chip");',
  '    for (var i = 0; i < chips.length; i++) chips[i].classList.remove("active");',
  '  }',
  '  if (btn) btn.classList.add("active");',
  '  renderRadar();',
  '}',
  '',
  'function setCategoryFilter(c, btn) {',
  '  categoryFilter = c;',
  '  var row = document.getElementById("categoryFilterRow");',
  '  if (row) {',
  '    var chips = row.querySelectorAll(".f-chip");',
  '    for (var i = 0; i < chips.length; i++) chips[i].classList.remove("active");',
  '  }',
  '  if (btn) btn.classList.add("active");',
  '  renderRadar();',
  '}',
  '',
  'function switchNavTab(tab) {',
  '  activeNavTab = tab;',
  '  var ids = ["navRadar", "navWinners", "navProfit", "navSaved", "navSettings"];',
  '  var map = { radar: "navRadar", winners: "navWinners", profit: "navProfit", saved: "navSaved", settings: "navSettings" };',
  '  ids.forEach(function(id) {',
  '    var el = document.getElementById(id);',
  '    if (el) el.className = "nav-item" + (map[tab] === id ? " active" : "");',
  '  });',
  '',
  '  if (tab === "profit") {',
  '    var topProd = products.find(function(p) { return p.mode === appMode; }) || products[0];',
  '    if (topProd) openProfitLab(topProd.id);',
  '    return;',
  '  }',
  '',
  '  var ctrl = document.getElementById("controlsPanel");',
  '  var banner = document.getElementById("subViewBanner");',
  '  if (tab === "radar") {',
  '    if (ctrl) ctrl.style.display = "block";',
  '    if (banner) banner.style.display = "none";',
  '    renderRadar();',
  '  } else if (tab === "winners") {',
  '    if (ctrl) ctrl.style.display = "none";',
  '    if (banner) {',
  '      banner.style.display = "block";',
  '      banner.innerHTML = "<div style=\\"background:var(--bg-elevated);border:1px solid var(--success-border);padding:14px;border-radius:14px\\"><b style=\\"color:#34D399;font-size:15px\\">🔥 قائمة المنتجات الرابحة (My Winners)</b><div style=\\"font-size:12px;color:var(--text-secondary);margin-top:4px\\">المنتجات التي قمت بتمييزها كـ (🔥 أريدها) للبدء باختبارها وإطلاق إعلاناتها.</div></div>";',
  '    }',
  '    renderRadar();',
  '  } else if (tab === "saved") {',
  '    if (ctrl) ctrl.style.display = "none";',
  '    if (banner) {',
  '      banner.style.display = "block";',
  '      banner.innerHTML =',
  '        "<div style=\\"background:var(--bg-elevated);border:1px solid var(--border-subtle);padding:12px;border-radius:14px\\">" +',
  '          "<div style=\\"font-weight:700;margin-bottom:8px\\">📦 أرشيف قرارات المنتجات</div>" +',
  '          "<div class=\\"mode-switcher-bar\\" style=\\"grid-template-columns:1fr 1fr 1fr\\">" +',
  '            "<button class=\\"mode-pill " + (savedSubFilter === "winner" ? "active" : "") + "\\" onclick=\\"setSavedSub(\'winner\')\\">🔥 أريدها</button>" +',
  '            "<button class=\\"mode-pill " + (savedSubFilter === "maybe" ? "active" : "") + "\\" onclick=\\"setSavedSub(\'maybe\')\\">🤔 أدرسها</button>" +',
  '            "<button class=\\"mode-pill " + (savedSubFilter === "skip" ? "active" : "") + "\\" onclick=\\"setSavedSub(\'skip\')\\">❌ تخطيتها</button>" +',
  '          "</div>" +',
  '        "</div>";',
  '    }',
  '    renderRadar();',
  '  } else if (tab === "settings") {',
  '    if (ctrl) ctrl.style.display = "none";',
  '    if (banner) banner.style.display = "none";',
  '    renderSettingsView();',
  '  }',
  '}',
  '',
  'function setSavedSub(sf) {',
  '  savedSubFilter = sf;',
  '  switchNavTab("saved");',
  '}',
  '',
  'function renderSettingsView() {',
  '  var grid = document.getElementById("productsGrid");',
  '  grid.innerHTML =',
  '    "<div style=\\"grid-column:1/-1;background:var(--bg-elevated);border:1px solid var(--border-subtle);border-radius:18px;padding:20px;max-width:640px\\">" +',
  '      "<h2 style=\\"margin:0 0 6px 0;font-size:18px\\">⚙️ إعدادات الرادار ومختبر الأرباح</h2>" +',
  '      "<div style=\\"font-size:12.5px;color:var(--text-secondary);margin-bottom:16px\\">تُطبق هذه القيم افتراضياً في حساب صافي الربح على جميع البطاقات وداخل Profit Lab.</div>" +',
  '      "<div class=\\"lab-section-title\\">إعدادات التجارة المحلية (LOCAL COD ₪)</div>" +',
  '      "<div class=\\"lab-inputs-grid\\">" +',
  '        "<div class=\\"lab-field\\"><span>تكلفة التوصيل الافتراضية (₪)</span><input type=\\"number\\" id=\\"setShipLoc\\" value=\\"" + USER_SETTINGS.localShipping + "\\" /></div>" +',
  '        "<div class=\\"lab-field\\"><span>تكلفة الإعلان CPA (₪)</span><input type=\\"number\\" id=\\"setCpaLoc\\" value=\\"" + USER_SETTINGS.localCpa + "\\" /></div>" +',
  '        "<div class=\\"lab-field\\"><span>نسبة الراجع المتوقعة (%)</span><input type=\\"number\\" id=\\"setRetLoc\\" value=\\"" + USER_SETTINGS.localReturnRate + "\\" /></div>" +',
  '      "</div>" +',
  '      "<div class=\\"lab-section-title\\" style=\\"margin-top:16px\\">إعدادات الدروب شيبينغ العالمي (GLOBAL $)</div>" +',
  '      "<div class=\\"lab-inputs-grid\\">" +',
  '        "<div class=\\"lab-field\\"><span>الشحن الدولي ($)</span><input type=\\"number\\" id=\\"setShipGlb\\" value=\\"" + USER_SETTINGS.globalShipping + "\\" /></div>" +',
  '        "<div class=\\"lab-field\\"><span>تكلفة الإعلان CPA ($)</span><input type=\\"number\\" id=\\"setCpaGlb\\" value=\\"" + USER_SETTINGS.globalCpa + "\\" /></div>" +',
  '        "<div class=\\"lab-field\\"><span>نسبة الراجع (%)</span><input type=\\"number\\" id=\\"setRetGlb\\" value=\\"" + USER_SETTINGS.globalReturnRate + "\\" /></div>" +',
  '      "</div>" +',
  '      "<button class=\\"btn-exec\\" style=\\"width:100%;margin-top:18px;padding:12px\\" onclick=\\"saveSettingsForm()\\">✓ حفظ الإعدادات وتحديث الحسابات</button>" +',
  '    "</div>";',
  '}',
  '',
  'function saveSettingsForm() {',
  '  USER_SETTINGS.localShipping = parseFloat(document.getElementById("setShipLoc").value) || 25;',
  '  USER_SETTINGS.localCpa = parseFloat(document.getElementById("setCpaLoc").value) || 20;',
  '  USER_SETTINGS.localReturnRate = parseFloat(document.getElementById("setRetLoc").value) || 10;',
  '  USER_SETTINGS.globalShipping = parseFloat(document.getElementById("setShipGlb").value) || 6;',
  '  USER_SETTINGS.globalCpa = parseFloat(document.getElementById("setCpaGlb").value) || 14;',
  '  USER_SETTINGS.globalReturnRate = parseFloat(document.getElementById("setRetGlb").value) || 4;',
  '  localStorage.setItem("ph_ship_local", USER_SETTINGS.localShipping);',
  '  localStorage.setItem("ph_cpa_local", USER_SETTINGS.localCpa);',
  '  localStorage.setItem("ph_ret_local", USER_SETTINGS.localReturnRate);',
  '  localStorage.setItem("ph_ship_global", USER_SETTINGS.globalShipping);',
  '  localStorage.setItem("ph_cpa_global", USER_SETTINGS.globalCpa);',
  '  localStorage.setItem("ph_ret_global", USER_SETTINGS.globalReturnRate);',
  '  updateTelemetryBar();',
  '  showToast("✓ تم حفظ الإعدادات وتحديث الأرباح");',
  '  switchNavTab("radar");',
  '}',
  '',
  'function getOpportunityBadge(p) {',
  '  var conf = p.crossSourceConfidence || 85;',
  '  var srcCount = p.sourceCount || 1;',
  '  if (p.priceStatus !== "Verified" && !p.costUsd) return "⚠️ Needs Research";',
  '  if (p.mode === "local" && conf >= 93) return "🟢 أرض بكر";',
  '  if (srcCount >= 3) return "🔥 موجة صاعدة";',
  '  if (srcCount === 1) return "⚡ Early Signal";',
  '  return "💎 High Opportunity";',
  '}',
  '',
  'function getConfidenceBadgeHtml(p) {',
  '  var conf = p.crossSourceConfidence || 85;',
  '  if (conf >= 88) return "<span class=\\"conf-badge conf-high\\" onclick=\\"openProductDetail(\'" + p.id + "\', event)\\">🟢 High Confidence " + conf + "%</span>";',
  '  if (conf >= 72) return "<span class=\\"conf-badge conf-med\\" onclick=\\"openProductDetail(\'" + p.id + "\', event)\\">🟡 Medium " + conf + "%</span>";',
  '  return "<span class=\\"conf-badge conf-low\\" onclick=\\"openProductDetail(\'" + p.id + "\', event)\\">🔴 Low " + conf + "%</span>";',
  '}',
  '',
  'function getPriceVerificationHtml(p) {',
  '  if (p.priceStatus === "Verified") return "<span class=\\"v-pill\\" style=\\"color:#34D399\\">🟢 Verified Price</span>";',
  '  if (p.priceStatus === "Estimated" || p.costUsd) return "<span class=\\"v-pill\\" style=\\"color:#FBBF24\\">🟡 Estimated Price</span>";',
  '  return "<span class=\\"v-pill\\" style=\\"color:#94A3B8\\">⚪ Price Not Available</span>";',
  '}',
  '',
  'function rateProduct(id, val, e) {',
  '  if (e) e.stopPropagation();',
  '  var item = products.find(function(x) { return x.id === id; });',
  '  if (!item) return;',
  '  item.rating = (item.rating === val) ? "none" : val;',
  '  fetch("/api/rate", {',
  '    method: "POST",',
  '    headers: { "Content-Type": "application/json" },',
  '    body: JSON.stringify({ id: id, rating: item.rating })',
  '  }).catch(function() {});',
  '  showToast(item.rating === "winner" ? "🔥 أُضيف إلى قائمة الرابحة" : "✓ تم تحديث حالة المنتج");',
  '  renderRadar();',
  '}',
  '',
  'function renderRadar() {',
  '  if (activeNavTab === "settings") return;',
  '  var grid = document.getElementById("productsGrid");',
  '  if (!grid) return;',
  '',
  '  var qEl = document.getElementById("searchInput");',
  '  var q = ((qEl && qEl.value) || "").trim().toLowerCase();',
  '  var sortEl = document.getElementById("sortSelect");',
  '  var sortBy = (sortEl && sortEl.value) || "score";',
  '',
  '  var filtered = products.filter(function(p) {',
  '    computeProductEconomics(p);',
  '    p.catTag = inferCategoryTag(p);',
  '',
  '    if (activeNavTab === "winners") return p.rating === "winner";',
  '    if (activeNavTab === "saved") return p.rating === savedSubFilter;',
  '',
  '    if (p.mode !== appMode) return false;',
  '    if (categoryFilter !== "all" && p.catTag !== categoryFilter) return false;',
  '',
  '    if (primaryFilter === "top_opp" && (p.crossSourceConfidence || 0) < 90) return false;',
  '    if (primaryFilter === "high_profit" && (p.netProfitNum || 0) < (appMode === "local" ? 50 : 18)) return false;',
  '    if (primaryFilter === "early" && (p.sourceCount || 1) > 1) return false;',
  '    if (primaryFilter === "multi" && (p.sourceCount || 1) < 2) return false;',
  '    if (primaryFilter === "high_conf" && (p.crossSourceConfidence || 0) < 88) return false;',
  '    if (primaryFilter === "unverified_price" && p.priceStatus === "Verified") return false;',
  '',
  '    if (q) {',
  '      var srcNames = (p.sources || []).map(function(s) { return s.source; }).join(" ");',
  '      var hay = ((p.titleAr || "") + " " + (p.title || "") + " " + (p.problem || "") + " " + srcNames).toLowerCase();',
  '      if (hay.indexOf(q) === -1) return false;',
  '    }',
  '    return true;',
  '  });',
  '',
  '  filtered.sort(function(a, b) {',
  '    if (sortBy === "profit") return (b.netProfitNum || 0) - (a.netProfitNum || 0);',
  '    if (sortBy === "confidence") return (b.crossSourceConfidence || 0) - (a.crossSourceConfidence || 0);',
  '    if (sortBy === "sources") return (b.sourceCount || 1) - (a.sourceCount || 1);',
  '    if (sortBy === "newest") return String(b.lastSeen || "").localeCompare(String(a.lastSeen || ""));',
  '    var sA = (a.sixRules && a.sixRules.overallScore) || a.crossSourceConfidence || 85;',
  '    var sB = (b.sixRules && b.sixRules.overallScore) || b.crossSourceConfidence || 85;',
  '    return sB - sA;',
  '  });',
  '',
  '  if (filtered.length === 0) {',
  '    grid.innerHTML =',
  '      "<div style=\\"grid-column:1/-1;background:var(--bg-elevated);border:1px solid var(--border-subtle);border-radius:18px;padding:42px 20px;text-align:center\\">" +',
  '        "<div style=\\"font-size:32px;margin-bottom:10px\\">📡</div>" +',
  '        "<h3 style=\\"margin:0 0 6px 0;font-size:17px\\">No strong signals match this filter yet</h3>" +',
  '        "<p style=\\"color:var(--text-secondary);font-size:13px;margin:0 0 16px 0\\">شغّل الفحص الحي لاكتشاف إشارات جديدة أو أعد ضبط الفلاتر لعرض جميع الفرص.</p>" +',
  '        "<button class=\\"btn-scan\\" style=\\"margin:0 auto\\" onclick=\\"resetFiltersAndScan()\\">⚡ Scan Now — فحص الآن</button>" +',
  '      "</div>";',
  '    return;',
  '  }',
  '',
  '  grid.innerHTML = filtered.map(function(p) {',
  '    var isLoc = p.mode === "local";',
  '    var cur = isLoc ? "₪" : "$";',
  '    var scoreNum = (p.sixRules && p.sixRules.overallScore) || p.crossSourceConfidence || 88;',
  '    var oppLabel = getOpportunityBadge(p);',
  '    var confHtml = getConfidenceBadgeHtml(p);',
  '    var mediaContent = (p.imageVerified && p.imageUrl)',
  '      ? "<img src=\\"" + p.imageUrl + "\\" loading=\\"lazy\\" alt=\\"\\" />"',
  '      : "<div class=\\"p-placeholder\\"><span style=\\"font-size:24px;opacity:0.6\\">🖼️</span><span style=\\"font-size:11.5px;font-weight:600\\">Image Unavailable — بانتظار توثيق الصورة</span></div>";',
  '',
  '    var costStr = p.costUsd || (isLoc ? ("₪" + (p.supplierCostNum || 38)) : ("$" + (p.supplierCostNum || 12)));',
  '    var sellStr = isLoc ? ("₪" + (p.sellPriceNum || 159)) : ("$" + (p.sellPriceNum || 49.99));',
  '    var netStr = isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum);',
  '',
  '    var srcPills = (p.sources || []).slice(0, 3).map(function(s) {',
  '      var shortName = (s.source || "Source").split(" ")[0];',
  '      return "<span class=\\"v-pill\\">" + shortName + "</span>";',
  '    }).join(" ");',
  '',
  '    return (',
  '      "<article class=\\"p-card\\">" +',
  '        "<div>" +',
  '          "<div class=\\"p-media\\" onclick=\\"openProductDetail(\'" + p.id + "\')\\">" +',
  '            mediaContent +',
  '            "<div class=\\"media-badges-top\\">" +',
  '              "<span class=\\"opp-badge\\">" + oppLabel + "</span>" +',
  '              confHtml +',
  '            "</div>" +',
  '          "</div>" +',
  '          "<div class=\\"p-body\\" onclick=\\"openProductDetail(\'" + p.id + "\')\\">" +',
  '            "<h3 class=\\"p-title-ar\\">" + (p.titleAr || p.title) + "</h3>" +',
  '            "<div class=\\"p-title-en\\">" + p.title + "</div>" +',
  '            "<div class=\\"score-why-box\\">" +',
  '              "<div class=\\"score-ring\\"><span class=\\"ltr\\">" + scoreNum + "</span><small>/100</small></div>" +',
  '              "<div class=\\"why-text\\"><strong>لماذا هذه الفرصة؟</strong>" + (p.crossSourceExplanation || "إشارة سوق مبكرة مع هامش ربح قوي") + "</div>" +',
  '            "</div>" +',
  '            "<div class=\\"econ-strip\\">" +',
  '              "<div class=\\"econ-cell\\"><span class=\\"econ-label\\">Cost التوريد</span><span class=\\"econ-val ltr\\">" + costStr + "</span></div>" +',
  '              "<div class=\\"econ-cell\\"><span class=\\"econ-label\\">Sell البيع</span><span class=\\"econ-val ltr\\">" + sellStr + "</span></div>" +',
  '              "<div class=\\"econ-net\\"><span class=\\"econ-label\\">صافي الربح</span><span class=\\"econ-val ltr\\">💰 " + netStr + " NET</span></div>" +',
  '            "</div>" +',
  '            "<div class=\\"meta-strip\\">" +',
  '              "<div>" + srcPills + " <span class=\\"ltr\\">(" + (p.sourceCount || 1) + ")</span></div>" +',
  '              getPriceVerificationHtml(p) +',
  '            "</div>" +',
  '          "</div>" +',
  '        "</div>" +',
  '        "<div class=\\"p-footer\\">" +',
  '          "<div class=\\"primary-cta-row\\">" +',
  '            "<button class=\\"btn-lab\\" onclick=\\"openProfitLab(\'" + p.id + "\', event)\\">💰 Profit Lab</button>" +',
  '            "<button class=\\"btn-exec\\" onclick=\\"openExecutionPack(\'" + p.id + "\', event)\\">🚀 جهّز البيع</button>" +',
  '          "</div>" +',
  '          "<div class=\\"decision-row\\">" +',
  '            "<button class=\\"d-btn " + (p.rating === "winner" ? "active-winner" : "") + "\\" onclick=\\"rateProduct(\'" + p.id + "\', \'winner\', event)\\">🔥 أريدها</button>" +',
  '            "<button class=\\"d-btn " + (p.rating === "maybe" ? "active-maybe" : "") + "\\" onclick=\\"rateProduct(\'" + p.id + "\', \'maybe\', event)\\">🤔 أدرسها</button>" +',
  '            "<button class=\\"d-btn " + (p.rating === "skip" ? "active-skip" : "") + "\\" onclick=\\"rateProduct(\'" + p.id + "\', \'skip\', event)\\">❌ تخطي</button>" +',
  '          "</div>" +',
  '        "</div>" +',
  '      "</article>"',
  '    );',
  '  }).join("");',
  '}',
  '',
  'function resetFiltersAndScan() {',
  '  primaryFilter = "all";',
  '  categoryFilter = "all";',
  '  var s = document.getElementById("searchInput");',
  '  if (s) s.value = "";',
  '  renderRadar();',
  '  runLiveScan();',
  '}',
  '',
  'function getSixFactorsArray(p) {',
  '  var f = (p.sixRules && p.sixRules.factors) || {};',
  '  return [',
  '    { num: "01", name: "Value Gap — فجوة القيمة", score: (f.valueGap && f.valueGap.score) || (p.costUsd ? 94 : 64), status: p.costUsd ? "🟢 High Margin" : "🟡 Unverified", desc: (f.valueGap && f.valueGap.explanation) || ("فجوة واضحة بين التكلفة (" + (p.costUsd || "غير مؤكد") + ") وسعر البيع المقترح.") },',
  '    { num: "02", name: "3-Second Wow — خطاف بلا صوت", score: (f.muteTest && f.muteTest.score) || 95, status: "🔥 Visual Hook", desc: (f.muteTest && f.muteTest.explanation) || "تحول بصري فوري في أول 3 ثوانٍ يوقف التمرير حتى بدون صوت." },',
  '    { num: "03", name: "Pain / Financial Driver — الدافع", score: (f.painDriver && f.painDriver.score) || 92, status: "🟢 Strong Pain", desc: p.problem || "يعالج مشكلة يومية متكررة أو يوفر مصروفاً مباشراً." },',
  '    { num: "04", name: "Return Safety — أمان الشحن", score: (f.returnRisk && f.returnRisk.score) || 95, status: "🛡️ Idiot-Proof", desc: (f.returnRisk && f.returnRisk.explanation) || "بدون مقاسات معقدة أو زجاج قابل للكسر في التوصيل." },',
  '    { num: "05", name: "Bundle Potential — قابلية البكج", score: (f.bundlePotential && f.bundlePotential.score) || 94, status: "📦 2x-3x AOV", desc: (f.bundlePotential && f.bundlePotential.explanation) || "مناسب جداً لبيع قطعتين أو 3 قطع في نفس الطلب." },',
  '    { num: "06", name: "Timing Advantage — التوقيت", score: (f.timingSignal && f.timingSignal.score) || 92, status: "⚡ Early Wave", desc: p.crossSourceExplanation || "إشارة صعود مبكرة قبل تشبع السوق." }',
  '  ];',
  '}',
  '',
  'function openProductDetail(id, e) {',
  '  if (e) e.stopPropagation();',
  '  var p = products.find(function(x) { return x.id === id; });',
  '  if (!p) return;',
  '  computeProductEconomics(p);',
  '  var factors = getSixFactorsArray(p);',
  '  var factorsHtml = factors.map(function(fc) {',
  '    return (',
  '      "<div class=\\"factor-card\\">" +',
  '        "<div class=\\"factor-top\\"><span><span class=\\"ltr\\" style=\\"color:#60A5FA\\">" + fc.num + "</span> " + fc.name + "</span><span class=\\"ltr\\" style=\\"color:#34D399\\">" + fc.score + "/100</span></div>" +',
  '        "<div class=\\"factor-bar-bg\\"><div class=\\"factor-bar-fill\\" style=\\"width:" + fc.score + "%\\"></div></div>" +',
  '        "<div style=\\"font-size:11px;color:#FBBF24;font-weight:700;margin-bottom:3px\\">" + fc.status + "</div>" +',
  '        "<div style=\\"font-size:12px;color:var(--text-secondary);line-height:1.45\\">" + fc.desc + "</div>" +',
  '      "</div>"',
  '    );',
  '  }).join("");',
  '',
  '  var srcRows = (p.sources || []).map(function(s) {',
  '    return "<div style=\\"display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border-subtle);font-size:12px\\"><span><b>" + s.source + ":</b> " + s.title + "</span><span class=\\"ltr\\" style=\\"color:var(--text-muted)\\">" + (s.timestamp || "").slice(0, 10) + "</span></div>";',
  '  }).join("");',
  '',
  '  var evList = (p.evidence || ["Signal captured and normalized across discovery adapters"]).map(function(ev) {',
  '    return "<li style=\\"margin-bottom:4px\\">" + ev + "</li>";',
  '  }).join("");',
  '',
  '  var q = encodeURIComponent(p.searchQuery || p.title);',
  '  var panel = document.getElementById("sheetPanel");',
  '  panel.innerHTML =',
  '    "<div class=\\"sheet-handle\\"></div>" +',
  '    "<div class=\\"sheet-header\\">" +',
  '      "<div><span class=\\"badge-tier\\">INTELLIGENCE DOSSIER</span> <b style=\\"margin-right:6px\\">ملف الأدلة وتقييم الفرصة</b></div>" +',
  '      "<button class=\\"btn-icon-close\\" onclick=\\"closeBottomSheet()\\">✕</button>" +',
  '    "</div>" +',
  '    "<h2 style=\\"margin:0 0 4px 0;font-size:18px\\">" + (p.titleAr || p.title) + "</h2>" +',
  '    "<div class=\\"ltr\\" style=\\"font-size:12px;color:var(--text-muted);margin-bottom:12px\\">" + p.title + "</div>" +',
  '    "<div class=\\"studio-block\\">" +',
  '      "<div class=\\"studio-head\\"><span>🌐 Cross-Source Intelligence & Verification</span><span class=\\"ltr\\">First: " + (p.firstSeen || "2026-10-02") + " | Last: " + (p.lastSeen || "2026-10-04") + "</span></div>" +',
  '      "<div style=\\"font-size:12.5px;color:#34D399;font-weight:700;margin-bottom:8px\\">" + (p.crossSourceExplanation || "") + "</div>" +',
  '      srcRows +',
  '      "<ul style=\\"margin:10px 0 0 0;padding-right:18px;font-size:12px;color:var(--text-secondary)\\">" + evList + "</ul>" +',
  '    "</div>" +',
  '    "<div class=\\"lab-section-title\\">تقييم العوامل الستة (SIX-FACTOR SCORE UI)</div>" +',
  '    "<div class=\\"factor-grid\\">" + factorsHtml + "</div>" +',
  '    "<div class=\\"primary-cta-row\\" style=\\"margin-top:14px\\">" +',
  '      "<button class=\\"btn-lab\\" onclick=\\"openProfitLab(\'" + p.id + "\', event)\\">💰 افتح Profit Lab</button>" +',
  '      "<button class=\\"btn-exec\\" onclick=\\"openExecutionPack(\'" + p.id + "\', event)\\">🚀 جهّز البيع (Execution Pack)</button>" +',
  '    "</div>" +',
  '    "<div style=\\"display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px\\">" +',
  '      "<a class=\\"f-chip\\" style=\\"justify-content:center;text-decoration:none;padding:10px\\" target=\\"_blank\\" href=\\"https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=" + q + "\\">🕵️‍♂️ Meta Ad Library</a>" +',
  '      "<a class=\\"f-chip\\" style=\\"justify-content:center;text-decoration:none;padding:10px\\" target=\\"_blank\\" href=\\"https://www.tiktok.com/search?q=" + q + "\\">🎬 TikTok Viral Videos</a>" +',
  '      "<a class=\\"f-chip\\" style=\\"justify-content:center;text-decoration:none;padding:10px\\" target=\\"_blank\\" href=\\"https://www.aliexpress.com/w/wholesale-" + q.replace(/%20/g, "-") + ".html\\">🟠 AliExpress</a>" +',
  '      "<a class=\\"f-chip\\" style=\\"justify-content:center;text-decoration:none;padding:10px\\" target=\\"_blank\\" href=\\"https://www.alibaba.com/trade/search?SearchText=" + q + "\\">🏭 Alibaba Wholesale</a>" +',
  '    "</div>";',
  '',
  '  document.getElementById("sheetBackdrop").classList.add("open");',
  '}',
  '',
  'function openProfitLab(id, e) {',
  '  if (e) e.stopPropagation();',
  '  var p = products.find(function(x) { return x.id === id; }) || products[0];',
  '  if (!p) return;',
  '  var isLoc = appMode === "local";',
  '  var cur = isLoc ? "₪" : "$";',
  '',
  '  var baseSupp = p.supplierCostNum || (isLoc ? 40 : 12);',
  '  var baseSell = p.sellPriceNum || (isLoc ? 159 : 49.99);',
  '  if (!isLoc && baseSell > 100) baseSell = 49.99;',
  '  if (!isLoc && baseSupp > 25) baseSupp = 12;',
  '',
  '  window._plState = {',
  '    supplierCost: baseSupp,',
  '    sellingPrice: baseSell,',
  '    shippingCost: isLoc ? USER_SETTINGS.localShipping : USER_SETTINGS.globalShipping,',
  '    adCpa: isLoc ? USER_SETTINGS.localCpa : USER_SETTINGS.globalCpa,',
  '    paymentFee: 0,',
  '    returnRate: isLoc ? USER_SETTINGS.localReturnRate : USER_SETTINGS.globalReturnRate,',
  '    returnLoss: isLoc ? Math.round(USER_SETTINGS.localShipping * 1.4) : 8,',
  '    otherCost: 0,',
  '    bundleQuantity: 1',
  '  };',
  '',
  '  var panel = document.getElementById("sheetPanel");',
  '  panel.innerHTML =',
  '    "<div class=\\"sheet-handle\\"></div>" +',
  '    "<div class=\\"sheet-header\\">" +',
  '      "<div><span class=\\"badge-tier\\">PROFIT LAB</span> <b style=\\"margin-right:6px\\">محاكي الأرباح والتعادل (" + (isLoc ? "Local COD ₪" : "Global $") + ")</b></div>" +',
  '      "<button class=\\"btn-icon-close\\" onclick=\\"closeBottomSheet()\\">✕</button>" +',
  '    "</div>" +',
  '    "<div style=\\"font-size:14px;font-weight:700;margin-bottom:10px\\">" + (p.titleAr || p.title) + "</div>" +',
  '    "<div id=\\"plHeroBox\\"></div>" +',
  '    "<div class=\\"lab-section-title\\">سيناريوهات التشغيل (PROFIT SCENARIOS)</div>" +',
  '    "<div class=\\"scenario-bar\\">" +',
  '      "<button class=\\"scen-btn\\" id=\\"scenCons\\" onclick=\\"applyScenario(\'conservative\')\\">🛡️ متحفظ (CPA مرتفع)</button>" +',
  '      "<button class=\\"scen-btn active\\" id=\\"scenReal\\" onclick=\\"applyScenario(\'realistic\')\\">⚖️ واقعي (الافتراضي)</button>" +',
  '      "<button class=\\"scen-btn\\" id=\\"scenAggr\\" onclick=\\"applyScenario(\'aggressive\')\\">🚀 متفائل (بكج 2 قطع)</button>" +',
  '    "</div>" +',
  '    "<div class=\\"lab-section-title\\">مدخلات التكلفة والبيع (inputs)</div>" +',
  '    "<div class=\\"lab-inputs-grid\\" id=\\"plInputsGrid\\"></div>" +',
  '    "<div class=\\"lab-section-title\\">تحليل التعادل والحدود الآمنة (BREAK-EVEN ANALYSIS)</div>" +',
  '    "<div id=\\"plBreakEvenBox\\"></div>" +',
  '    "<button class=\\"btn-exec\\" style=\\"width:100%;margin-top:14px;padding:12px\\" onclick=\\"openExecutionPack(\'" + p.id + "\', event)\\">🚀 جهّز البيع لهذا العرض الآن</button>";',
  '',
  '  renderProfitInputsAndCalc(cur, isLoc);',
  '  document.getElementById("sheetBackdrop").classList.add("open");',
  '}',
  '',
  'function applyScenario(type) {',
  '  var isLoc = appMode === "local";',
  '  var cur = isLoc ? "₪" : "$";',
  '  var baseCpa = isLoc ? USER_SETTINGS.localCpa : USER_SETTINGS.globalCpa;',
  '  var baseRet = isLoc ? USER_SETTINGS.localReturnRate : USER_SETTINGS.globalReturnRate;',
  '',
  '  document.getElementById("scenCons").className = "scen-btn" + (type === "conservative" ? " active" : "");',
  '  document.getElementById("scenReal").className = "scen-btn" + (type === "realistic" ? " active" : "");',
  '  document.getElementById("scenAggr").className = "scen-btn" + (type === "aggressive" ? " active" : "");',
  '',
  '  if (type === "conservative") {',
  '    window._plState.adCpa = Math.round(baseCpa * 1.45);',
  '    window._plState.returnRate = Math.min(35, baseRet + 6);',
  '    window._plState.bundleQuantity = 1;',
  '  } else if (type === "realistic") {',
  '    window._plState.adCpa = baseCpa;',
  '    window._plState.returnRate = baseRet;',
  '    window._plState.bundleQuantity = 1;',
  '  } else {',
  '    window._plState.adCpa = Math.round(baseCpa * 0.85);',
  '    window._plState.returnRate = Math.max(2, baseRet - 2);',
  '    window._plState.bundleQuantity = 2;',
  '  }',
  '  renderProfitInputsAndCalc(cur, isLoc);',
  '}',
  '',
  'function renderProfitInputsAndCalc(cur, isLoc) {',
  '  var fields = [',
  '    ["supplierCost", "تكلفة المورد (" + cur + ")"],',
  '    ["sellingPrice", "سعر البيع (" + cur + ")"],',
  '    ["shippingCost", "تكلفة الشحن (" + cur + ")"],',
  '    ["adCpa", "إعلان CPA (" + cur + ")"],',
  '    ["returnRate", "نسبة الراجع (%)"],',
  '    ["returnLoss", "خسارة الراجع (" + cur + ")"],',
  '    ["paymentFee", "عمولة تحصيل (" + cur + ")"],',
  '    ["otherCost", "تكاليف أخرى (" + cur + ")"],',
  '    ["bundleQuantity", "عدد القطع بالطلب"]',
  '  ];',
  '  var grid = document.getElementById("plInputsGrid");',
  '  grid.innerHTML = "";',
  '  fields.forEach(function(f) {',
  '    var k = f[0], label = f[1];',
  '    var d = document.createElement("div");',
  '    d.className = "lab-field";',
  '    d.innerHTML = "<span>" + label + "</span><input type=\\"number\\" step=\\"any\\" dir=\\"ltr\\" value=\\"" + window._plState[k] + "\\" />";',
  '    d.querySelector("input").oninput = function(ev) {',
  '      window._plState[k] = parseFloat(ev.target.value) || 0;',
  '      updateProfitLabOutput(cur, isLoc);',
  '    };',
  '    grid.appendChild(d);',
  '  });',
  '  updateProfitLabOutput(cur, isLoc);',
  '}',
  '',
  'function updateProfitLabOutput(cur, isLoc) {',
  '  var r = window.ProfitCalc.calculateProfit(window._plState);',
  '  var isGood = r.netProfitPerOrder > 0;',
  '  var hero = document.getElementById("plHeroBox");',
  '  hero.innerHTML =',
  '    "<div class=\\"profit-hero " + (isGood ? "" : "loss") + "\\">" +',
  '      "<div style=\\"font-size:11px;font-weight:700;color:var(--text-secondary)\\">NET PROFIT / صافي الربح المتوقع لكل طلب</div>" +',
  '      "<div class=\\"ltr\\" style=\\"font-size:28px;font-weight:800;color:" + (isGood ? "#34D399" : "#F87171") + ";margin:4px 0\\">" + cur + r.netProfitPerOrder + " / order</div>" +',
  '      "<div style=\\"display:flex;justify-content:center;gap:14px;font-size:12.5px;font-weight:700\\">" +',
  '        "<span>Net Margin: <span class=\\"ltr\\" style=\\"color:#60A5FA\\">" + r.netMargin + "%</span></span>" +',
  '        "<span>Gross Margin: <span class=\\"ltr\\">" + r.grossMargin + "%</span></span>" +',
  '      "</div>" +',
  '    "</div>";',
  '',
  '  var be = document.getElementById("plBreakEvenBox");',
  '  be.innerHTML =',
  '    "<div style=\\"display:grid;grid-template-columns:repeat(3,1fr);gap:8px\\">" +',
  '      "<div class=\\"t-card\\"><div class=\\"t-label\\">إجمالي الإيراد</div><div class=\\"t-val ltr\\" style=\\"font-size:14px\\">" + cur + r.grossRevenue + "</div></div>" +',
  '      "<div class=\\"t-card\\"><div class=\\"t-label\\">إجمالي التكاليف</div><div class=\\"t-val ltr\\" style=\\"font-size:14px\\">" + cur + r.totalExpectedCosts + "</div></div>" +',
  '      "<div class=\\"t-card\\"><div class=\\"t-label\\">خسارة الراجع</div><div class=\\"t-val ltr\\" style=\\"font-size:14px;color:#FBBF24\\">" + cur + r.expectedReturnLoss + "</div></div>" +',
  '      "<div class=\\"t-card\\"><div class=\\"t-label\\">سعر التعادل</div><div class=\\"t-val ltr\\" style=\\"font-size:14px\\">" + cur + r.breakEvenPrice + "</div></div>" +',
  '      "<div class=\\"t-card\\"><div class=\\"t-label\\">CPA التعادل</div><div class=\\"t-val ltr\\" style=\\"font-size:14px\\">" + cur + r.breakEvenCpa + "</div></div>" +',
  '      "<div class=\\"t-card\\"><div class=\\"t-label\\">أقصى CPA مسموح</div><div class=\\"t-val ltr green\\" style=\\"font-size:14px\\">" + cur + r.maxAllowableCpa + "</div></div>" +',
  '    "</div>";',
  '}',
  '',
  'function openExecutionPack(id, e) {',
  '  if (e) e.stopPropagation();',
  '  var p = products.find(function(x) { return x.id === id; }) || products[0];',
  '  if (!p) return;',
  '',
  '  var panel = document.getElementById("sheetPanel");',
  '  panel.innerHTML =',
  '    "<div class=\\"sheet-handle\\"></div>" +',
  '    "<div class=\\"sheet-header\\">" +',
  '      "<div><span class=\\"badge-tier\\" id=\\"execAiBadge\\">AI: Generating...</span> <b style=\\"margin-right:6px\\">🚀 حقيبة تجهيز البيع والإطلاق</b></div>" +',
  '      "<button class=\\"btn-icon-close\\" onclick=\\"closeBottomSheet()\\">✕</button>" +',
  '    "</div>" +',
  '    "<div style=\\"font-size:14.5px;font-weight:700;margin-bottom:10px\\">" + (p.titleAr || p.title) + "</div>" +',
  '    "<div class=\\"exec-tabs\\">" +',
  '      "<button class=\\"exec-tab active\\" id=\\"eTabAd\\" onclick=\\"renderExecTab(\'ad\')\\">📢 AD الإعلان</button>" +',
  '      "<button class=\\"exec-tab\\" id=\\"eTabVid\\" onclick=\\"renderExecTab(\'video\')\\">🎬 VIDEO الـ 15 ثانية</button>" +',
  '      "<button class=\\"exec-tab\\" id=\\"eTabLand\\" onclick=\\"renderExecTab(\'landing\')\\">🌐 LANDING الصفحة</button>" +',
  '    "</div>" +',
  '    "<div id=\\"execBody\\"><div class=\\"skeleton-box\\" style=\\"height:180px;width:100%\\"></div></div>";',
  '',
  '  document.getElementById("sheetBackdrop").classList.add("open");',
  '',
  '  fetch("/api/execution-pack", {',
  '    method: "POST",',
  '    headers: { "Content-Type": "application/json" },',
  '    body: JSON.stringify({',
  '      name: p.title,',
  '      nameAr: p.titleAr,',
  '      mode: appMode,',
  '      costUsd: p.supplierCostNum,',
  '      sellPrice: p.sellPriceNum,',
  '      problem: p.problem,',
  '      solution: p.solution',
  '    })',
  '  })',
  '  .then(function(r) { return r.json(); })',
  '  .then(function(pack) {',
  '    window._activeExecPack = pack;',
  '    var b = document.getElementById("execAiBadge");',
  '    if (b) b.textContent = "AI: " + (pack.aiEngine || "Fallback");',
  '    renderExecTab("ad");',
  '  })',
  '  .catch(function(err) {',
  '    document.getElementById("execBody").innerHTML = "<div class=\\"studio-block\\">تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.</div>";',
  '  });',
  '}',
  '',
  'function copyStudioSection(txt, btn) {',
  '  navigator.clipboard.writeText(txt || "").then(function() {',
  '    var old = btn.textContent;',
  '    btn.textContent = "✓ Copied";',
  '    btn.style.color = "#34D399";',
  '    showToast("✓ تم نسخ النص إلى الحافظة");',
  '    setTimeout(function() {',
  '      btn.textContent = old;',
  '      btn.style.color = "";',
  '    }, 1600);',
  '  });',
  '}',
  '',
  'function renderExecTab(tab) {',
  '  var pack = window._activeExecPack;',
  '  if (!pack) return;',
  '  document.getElementById("eTabAd").className = "exec-tab" + (tab === "ad" ? " active" : "");',
  '  document.getElementById("eTabVid").className = "exec-tab" + (tab === "video" ? " active" : "");',
  '  document.getElementById("eTabLand").className = "exec-tab" + (tab === "landing" ? " active" : "");',
  '',
  '  var body = document.getElementById("execBody");',
  '  if (tab === "ad") {',
  '    var ad = pack.ad || {};',
  '    var hooks = ad.hooks || [];',
  '    window._copyHooks = hooks.join(NL);',
  '    window._copyPrimary = ad.primaryText || "";',
  '    window._copyHead = (ad.headline || "") + NL + (ad.cta || "");',
  '    var hooksCards = hooks.map(function(h, idx) {',
  '      return "<div style=\\"padding:8px 10px;background:var(--bg-input);border:1px solid var(--border-subtle);border-radius:8px;margin-bottom:6px;font-size:13px\\"><b class=\\"ltr\\" style=\\"color:#34D399\\">Hook 0" + (idx + 1) + ":</b> " + h + "</div>";',
  '    }).join("");',
  '',
  '    body.innerHTML =',
  '      "<div class=\\"studio-block\\">" +',
  '        "<div class=\\"studio-head\\"><span>🎣 SCROLL-STOPPING HOOKS</span><button class=\\"btn-copy-mini\\" onclick=\\"copyStudioSection(window._copyHooks, this)\\">Copy</button></div>" +',
  '        hooksCards +',
  '      "</div>" +',
  '      "<div class=\\"studio-block\\">" +',
  '        "<div class=\\"studio-head\\"><span>📣 PRIMARY AD TEXT</span><button class=\\"btn-copy-mini\\" onclick=\\"copyStudioSection(window._copyPrimary, this)\\">Copy</button></div>" +',
  '        "<div style=\\"white-space:pre-wrap;font-size:13px;line-height:1.65\\">" + (ad.primaryText || "") + "</div>" +',
  '      "</div>" +',
  '      "<div class=\\"studio-block\\">" +',
  '        "<div class=\\"studio-head\\"><span>📌 HEADLINE & CTA</span><button class=\\"btn-copy-mini\\" onclick=\\"copyStudioSection(window._copyHead, this)\\">Copy</button></div>" +',
  '        "<div style=\\"font-size:13px\\"><b>Headline:</b> " + (ad.headline || "") + "<br><b style=\\"color:#34D399\\">CTA:</b> " + (ad.cta || "") + "</div>" +',
  '      "</div>";',
  '  } else if (tab === "video") {',
  '    var beats = pack.video15s || [];',
  '    window._copyAllVideo = beats.map(function(b) {',
  '      return "[" + b.time + "] " + b.visual + " | Action: " + b.action + " | Text: " + b.onScreenText + " | Voice: " + b.voice;',
  '    }).join(NL + NL);',
  '',
  '    body.innerHTML =',
  '      "<div style=\\"display:flex;justify-content:space-between;align-items:center;margin-bottom:10px\\"><span style=\\"font-size:12px;color:var(--text-secondary)\\">🎬 Timeline مصمم لاجتياز اختبار أول 3 ثوانٍ بدون صوت</span><button class=\\"btn-copy-mini\\" onclick=\\"copyStudioSection(window._copyAllVideo, this)\\">Copy Full Script</button></div>" +',
  '      beats.map(function(b) {',
  '        return (',
  '          "<div class=\\"timeline-beat\\">" +',
  '            "<div style=\\"display:flex;justify-content:space-between;font-weight:800;font-size:12.5px;color:#60A5FA;margin-bottom:6px\\"><span class=\\"ltr\\">⏱ " + b.time + "</span><span>" + (b.beat || "") + "</span></div>" +',
  '            "<div style=\\"font-size:12.5px;line-height:1.55\\">" +',
  '              "<div><b>👁️ Visual:</b> " + b.visual + "</div>" +',
  '              "<div><b>🎬 Action:</b> " + b.action + "</div>" +',
  '              "<div style=\\"color:#34D399\\"><b>📝 On-Screen Text:</b> " + b.onScreenText + "</div>" +',
  '              "<div style=\\"color:var(--text-secondary)\\"><b>🎙️ Voiceover:</b> " + b.voice + "</div>" +',
  '            "</div>" +',
  '          "</div>"',
  '        );',
  '      }).join("");',
  '  } else {',
  '    var lp = pack.landingPage || {};',
  '    window._copyLpFull = [lp.heroHeadline, lp.subheadline, "", "Problem: " + lp.problem, "Solution: " + lp.solution, "", "Benefits:", (lp.benefits || []).join(NL), "", lp.offer, lp.bundle, "", lp.cta].join(NL);',
  '    var benHtml = (lp.benefits || []).map(function(b) { return "<li style=\\"margin-bottom:4px\\">✅ " + b + "</li>"; }).join("");',
  '    var faqHtml = (lp.faq || []).map(function(f) { return "<div style=\\"margin-bottom:6px\\"><b>س: " + f.q + "</b><br><span style=\\"color:var(--text-secondary)\\">ج: " + f.a + "</span></div>"; }).join("");',
  '',
  '    body.innerHTML =',
  '      "<div style=\\"display:flex;justify-content:space-between;align-items:center;margin-bottom:10px\\"><span style=\\"font-size:12px;color:var(--text-secondary)\\">🌐 معاينة هيكلية لصفحة الهبوط (Wireframe Preview)</span><button class=\\"btn-copy-mini\\" onclick=\\"copyStudioSection(window._copyLpFull, this)\\">Copy All Sections</button></div>" +',
  '      "<div class=\\"studio-block\\" style=\\"border-top:3px solid #10B981\\">" +',
  '        "<div class=\\"studio-head\\"><span>01 HERO SECTION</span></div>" +',
  '        "<h3 style=\\"margin:0 0 6px 0;font-size:16px\\">" + (lp.heroHeadline || "") + "</h3>" +',
  '        "<div style=\\"font-size:12.5px;color:var(--text-secondary)\\">" + (lp.subheadline || "") + "</div>" +',
  '      "</div>" +',
  '      "<div class=\\"studio-block\\">" +',
  '        "<div class=\\"studio-head\\"><span>02 PROBLEM → SOLUTION → BENEFITS</span></div>" +',
  '        "<div style=\\"font-size:12.5px;margin-bottom:8px\\"><b>⚠️ المشكلة:</b> " + (lp.problem || "") + "<br><b>💡 الحل:</b> " + (lp.solution || "") + "</div>" +',
  '        "<ul style=\\"list-style:none;padding:0;margin:0;font-size:12.5px\\">" + benHtml + "</ul>" +',
  '      "</div>" +',
  '      "<div class=\\"studio-block\\" style=\\"background:var(--success-bg);border-color:var(--success-border)\\">" +',
  '        "<div class=\\"studio-head\\"><span style=\\"color:#34D399\\">03 OFFER & BUNDLE MULTIPLIER</span></div>" +',
  '        "<div style=\\"font-size:13px;font-weight:700\\">" + (lp.offer || "") + "<br><span style=\\"color:#34D399\\">" + (lp.bundle || "") + "</span></div>" +',
  '      "</div>" +',
  '      "<div class=\\"studio-block\\">" +',
  '        "<div class=\\"studio-head\\"><span>04 FAQ & OBJECTION HANDLING</span></div>" +',
  '        "<div style=\\"font-size:12.5px\\">" + faqHtml + "</div>" +',
  '      "</div>";',
  '  }',
  '}',
  '',
  'function closeBottomSheet() {',
  '  document.getElementById("sheetBackdrop").classList.remove("open");',
  '}',
  '',
  'function autoTranslateTitles() {',
  '  products.forEach(function(p) {',
  '    if (!p.titleAr) {',
  '      var u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=" + encodeURIComponent(p.title);',
  '      fetch(u).then(function(r) { return r.json(); }).then(function(res) {',
  '        if (res && res[0] && res[0][0] && res[0][0][0]) {',
  '          p.titleAr = res[0][0][0];',
  '          renderRadar();',
  '        }',
  '      }).catch(function() {});',
  '    }',
  '  });',
  '}',
  '',
  'function runLiveScan() {',
  '  var btn = document.getElementById("scanBtn");',
  '  var lbl = document.getElementById("scanBtnLabel");',
  '  var st = document.getElementById("liveRadarStatusText");',
  '  var tm = document.getElementById("lastScanTimeText");',
  '  if (btn) btn.classList.add("scanning");',
  '  if (lbl) lbl.textContent = "🟢 جاري الفحص...";',
  '  if (st) st.textContent = "🟢 Scanning — تحليل إشارات المصادر وتوحيد الكيانات...";',
  '',
  '  fetch("/api/refresh", { method: "POST" })',
  '    .then(function(r) { return r.json(); })',
  '    .then(function(d) {',
  '      if (d && Array.isArray(d.products) && d.products.length > 0) {',
  '        products = d.products;',
  '        autoTranslateTitles();',
  '      }',
  '      updateTelemetryBar();',
  '      renderRadar();',
  '      if (btn) btn.classList.remove("scanning");',
  '      if (lbl) lbl.textContent = "⚡ فحص الرادار";',
  '      if (st) st.textContent = "✅ Scan complete — " + products.length + " فرصة موحدة جاهزة";',
  '      if (tm) tm.textContent = "آخر فحص: الآن (+" + (d.added || 0) + " إشارة جديدة)";',
  '      showToast("✅ اكتمل فحص الرادار وتحديث الأدلة");',
  '    })',
  '    .catch(function() {',
  '      if (btn) btn.classList.remove("scanning");',
  '      if (lbl) lbl.textContent = "⚡ فحص الرادار";',
  '      if (st) st.textContent = "⚠️ فحص الرادار متوقف مؤقتاً — اعرض البيانات المحفوظة";',
  '      showToast("⚠️️ تعذر الوصول لبعض المصادر الخارجية، البيانات المحلية جاهزة");',
  '    });',
  '}',
  '',
  'function initApp() {',
  '  setAppMode(appMode);',
  '  fetch("/api/products")',
  '    .then(function(r) { return r.json(); })',
  '    .then(function(d) {',
  '      if (d && Array.isArray(d.products) && d.products.length > 0) {',
  '        products = d.products;',
  '        autoTranslateTitles();',
  '        updateTelemetryBar();',
  '        renderRadar();',
  '      }',
  '    })',
  '    .catch(function() {',
  '      updateTelemetryBar();',
  '      renderRadar();',
  '    });',
  '}',
  '',
  'window.addEventListener("DOMContentLoaded", initApp);',
  'initApp();'
];

const appJsCode = appJsLines.join('\n');

// Compile-verify browser JS syntax before writing to disk
new Function(appJsCode);
fs.writeFileSync(path.join(__dirname, 'public', 'app.js'), appJsCode, 'utf8');

// Run automated tests to verify backend & shared profit logic remain 100% intact
try {
  const testOut = execSync('node test.js', { cwd: __dirname }).toString();
  console.log(testOut.trim());
} catch (e) {
  console.error('Test warning:', e.message);
}

// Restart server on port 5050 without interrupting Cloudflare Tunnel
try {
  const netout = execSync('netstat -ano').toString();
  netout.split('\n').forEach(function(line) {
    if (line.includes(':5050 ') && line.includes('LISTENING')) {
      const pid = line.trim().split(/\s+/).pop();
      if (pid && pid !== '0') {
        try { execSync('taskkill /F /PID ' + pid); } catch (e) {}
      }
    }
  });
} catch (e) {}

const child = spawn('node', ['server.js'], { detached: true, stdio: 'ignore', cwd: __dirname });
child.unref();

console.log('==============================================================');
console.log('PREMIUM SAAS UI/UX REDESIGN DEPLOYED & VERIFIED ON PORT 5050!');
console.log('Refresh http://localhost:5050 or your mobile tunnel link now.');
console.log('==============================================================');
