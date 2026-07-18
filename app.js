/**
 * DEFORESTATION SENTINEL — MAIN APPLICATION COORDINATOR
 */

// Global App State
const state = {
  gridSize: 8,
  tileSize: 64, // 512px canvas / 8 cells
  currentBrushMode: 'inspect', // 'inspect' or 'deforest'
  selectedTile: null, // {x, y}
  isPlaying: false,
  passIntervalId: null,
  rowScanTimeoutId: null,
  passDurationMs: 3000,
  activeQueueTab: 'critical', // 'critical' or 'review'
  
  // Agent instances
  feedAgent: null,
  baselineAgent: null,
  watcherAgent: null,
  triageAgent: null,
  escalationAgent: null,
  
  // Simulation tracking
  currentPassAnomalies: []
};

// Canvas elements
let mapCanvas, mapCtx;
let bufferCanvas, bufferCtx;
let historyCanvas, historyCtx;
let previewCanvas, previewCtx;

// Initialize app when DOM loads
window.addEventListener('DOMContentLoaded', () => {
  initElements();
  initAgents();
  resetSimulation();
  startClock();
});

// Setup Clock
function startClock() {
  const clockEl = document.getElementById('clock');
  setInterval(() => {
    const now = new Date();
    clockEl.textContent = `UTC ${now.toISOString().split('T')[1].substring(0, 8)}`;
  }, 1000);
}

// Elements setup
function initElements() {
  mapCanvas = document.getElementById('satellite-canvas');
  mapCtx = mapCanvas.getContext('2d');
  
  // Offscreen buffer canvas for image classification
  bufferCanvas = document.createElement('canvas');
  bufferCanvas.width = 64;
  bufferCanvas.height = 64;
  bufferCtx = bufferCanvas.getContext('2d');

  // Preview canvas
  previewCanvas = document.getElementById('tile-preview-canvas');
  previewCtx = previewCanvas.getContext('2d');

  // Create grid overlays
  const gridOverlay = document.getElementById('satellite-grid-overlay');
  gridOverlay.innerHTML = '';
  for (let y = 0; y < state.gridSize; y++) {
    for (let x = 0; x < state.gridSize; x++) {
      const cell = document.createElement('div');
      cell.className = 'grid-cell-overlay';
      cell.dataset.x = x;
      cell.dataset.y = y;
      cell.id = `cell-${x}-${y}`;
      cell.addEventListener('click', () => handleCellClick(x, y));
      gridOverlay.appendChild(cell);
    }
  }

  // Subscribe to broker events
  AgentBroker.subscribe('telemetry', addTelemetryLog);
  AgentBroker.subscribe('pass-started', runSatellitePass);
  AgentBroker.subscribe('anomaly-detected', handleWatcherAnomaly);
  AgentBroker.subscribe('alert-escalated', updateQueueUI);
  AgentBroker.subscribe('alert-acknowledged', handleAckUIUpdate);
}

// Initialize Agents
function initAgents() {
  state.feedAgent = new FeedAgent(state.gridSize);
  state.baselineAgent = new BaselineAgent();
  state.watcherAgent = new WatcherAgent(state.baselineAgent);
  state.triageAgent = new TriageAgent();
  state.escalationAgent = new EscalationAgent();
}

// Telemetry log list
function addTelemetryLog(log) {
  const logContainer = document.getElementById('telemetry-log');
  const entry = document.createElement('div');
  entry.className = `log-entry ${log.agent.toLowerCase()}`;
  entry.innerHTML = `
    <span class="timestamp">[${log.timestamp}]</span>
    <span class="agent-tag">${log.agent.toUpperCase()} ➔</span>
    <span class="message">${escapeHtml(log.message)}</span>
  `;
  logContainer.appendChild(entry);
  logContainer.scrollTop = logContainer.scrollHeight;
}

function clearTelemetry() {
  document.getElementById('telemetry-log').innerHTML = '';
}

// Reset Simulation
function resetSimulation() {
  stopSimulation();
  state.baselineAgent.clear();
  state.escalationAgent.clear();
  
  // Reset Feed Scenario
  const scenario = state.feedAgent.activeScenario;
  state.feedAgent.setScenario(scenario);
  
  // Clear alerts list
  state.currentPassAnomalies = [];
  
  // Reset DOM
  document.getElementById('pass-number').textContent = `1 / 5`;
  document.getElementById('alert-count').textContent = '0 CRITICAL';
  document.getElementById('review-count').textContent = '0 REVIEW';
  document.getElementById('alert-queue').innerHTML = '<div class="empty-state">No anomalies detected. Grid is stable.</div>';
  
  // Sync the play/pause button text to match stopped state
  const btn = document.getElementById('play-pause-btn');
  if (btn) {
    btn.innerHTML = '<span class="icon">▶</span> RESUME';
    btn.classList.remove('main-ctrl');
  }

  // Reset overlay cell styles
  const cells = document.querySelectorAll('.grid-cell-overlay');
  cells.forEach(c => c.className = 'grid-cell-overlay');

  // De-select inspector
  closeInspector();

  // Run the first pass to establish baseline
  runSatellitePass(1);
}

function toggleSimulation() {
  const btn = document.getElementById('play-pause-btn');
  if (state.isPlaying) {
    stopSimulation();
    btn.innerHTML = '<span class="icon">▶</span> RESUME';
    btn.classList.remove('main-ctrl');
  } else {
    startSimulation();
    btn.innerHTML = '<span class="icon">⏸</span> PAUSE';
    btn.classList.add('main-ctrl');
  }
}

function startSimulation() {
  state.isPlaying = true;
  runPassSequence();
}

function stopSimulation() {
  state.isPlaying = false;
  if (state.passIntervalId) {
    clearTimeout(state.passIntervalId);
    state.passIntervalId = null;
  }
  if (state.rowScanTimeoutId) {
    clearTimeout(state.rowScanTimeoutId);
    state.rowScanTimeoutId = null;
  }
  // Remove scanner sweep when stopped
  const scanner = document.getElementById('scanner-line');
  if (scanner) {
    scanner.classList.remove('scanning');
  }
}

function runPassSequence() {
  if (!state.isPlaying) return;
  
  state.feedAgent.simulatePass();
  
  state.passIntervalId = setTimeout(() => {
    state.feedAgent.currentPass++;
    if (state.feedAgent.currentPass > state.feedAgent.maxPasses) {
      state.feedAgent.currentPass = 1;
    }
    runPassSequence();
  }, state.passDurationMs);
}

function stepSimulation() {
  stopSimulation();
  const btn = document.getElementById('play-pause-btn');
  btn.innerHTML = '<span class="icon">▶</span> RESUME';
  btn.classList.remove('main-ctrl');

  state.feedAgent.simulatePass();
  state.feedAgent.currentPass++;
  if (state.feedAgent.currentPass > state.feedAgent.maxPasses) {
    state.feedAgent.currentPass = 1;
  }
}

function updateSpeed(val) {
  document.getElementById('speed-val').textContent = `${val}s`;
  state.passDurationMs = val * 1000;
}

function setBrushMode(mode) {
  state.currentBrushMode = mode;
  document.querySelectorAll('.brush-btn').forEach(btn => btn.classList.remove('active'));
  
  if (mode === 'inspect') {
    document.getElementById('brush-inspect').classList.add('active');
  } else {
    document.getElementById('brush-deforest').classList.add('active');
  }
}

function triggerScenario(scenario) {
  state.feedAgent.setScenario(scenario);
  resetSimulation();
  startSimulation();
  
  const playBtn = document.getElementById('play-pause-btn');
  playBtn.innerHTML = '<span class="icon">⏸</span> PAUSE';
  playBtn.classList.add('main-ctrl');
}

// ----------------------------------------------------
// GRID ANIMATION & WORKFLOW
// ----------------------------------------------------
function runSatellitePass(passNum) {
  document.getElementById('pass-number').textContent = `${passNum} / 5`;
  
  // Visual scanline overlay triggers
  const scanner = document.getElementById('scanner-line');
  scanner.classList.remove('scanning');
  void scanner.offsetWidth; // Trigger reflow to restart animation
  scanner.classList.add('scanning');

  state.currentPassAnomalies = [];
  
  // We process the grid row-by-row to simulate a scanning sweep
  let row = 0;
  function processRow() {
    if (row >= state.gridSize) {
      // Pass processing completed. Compile triage.
      processTriageQueue();
      return;
    }

    for (let x = 0; x < state.gridSize; x++) {
      // Get tile type for this pass
      const tile = state.feedAgent.grid[row][x];
      const type = tile.history[passNum - 1];

      // Draw to buffer
      state.feedAgent.drawTileToContext(bufferCtx, x, row, type, tile.noiseSeed);
      
      // Copy from buffer to main map canvas
      mapCtx.drawImage(bufferCanvas, 0, 0, 64, 64, x * state.tileSize, row * state.tileSize, state.tileSize, state.tileSize);
      
      // Draw thin visual grid borders on map canvas
      mapCtx.strokeStyle = 'rgba(255,255,255,0.08)';
      mapCtx.lineWidth = 1;
      mapCtx.strokeRect(x * state.tileSize, row * state.tileSize, state.tileSize, state.tileSize);

      // Run baseline ResNet50 classifier
      const record = state.baselineAgent.classify(x, row, bufferCtx);

      // Watcher agent scans for land-cover shifts
      state.watcherAgent.processTileChange(x, row, record);
    }
    
    row++;
    // Stagger row processing slightly to sync visual scanline sweep (3000ms total / 8 rows = ~300ms per row)
    state.rowScanTimeoutId = setTimeout(processRow, state.passDurationMs / 10);
  }

  // Clear any existing row scan timeouts to prevent overlapping sweeps
  if (state.rowScanTimeoutId) {
    clearTimeout(state.rowScanTimeoutId);
    state.rowScanTimeoutId = null;
  }
  processRow();
}

// Collect watcher anomalies during the current pass sweep
function handleWatcherAnomaly(signal) {
  state.currentPassAnomalies.push(signal);
  
  // Highlight cell visual state
  const cell = document.getElementById(`cell-${signal.x}-${signal.y}`);
  cell.classList.add('alerted');
}

// Triage Agent processes all accumulated watcher signals for the pass
function processTriageQueue() {
  if (state.currentPassAnomalies.length === 0) return;

  logTelemetry('Triage', `Triage agent activated. Analyzing ${state.currentPassAnomalies.length} anomaly vectors...`, 'triage');
  
  // Create a copy of the anomalies list to avoid mutation issues
  const signalsToProcess = [...state.currentPassAnomalies];
  
  signalsToProcess.forEach(signal => {
    // Triage calculates incident severity, cluster size, and cause diagnosis
    const report = state.triageAgent.triageSignal(signal, signalsToProcess);
    
    // Escalation routes to either alert queue or needs review
    state.escalationAgent.routeReport(report);
  });

  // If inspector panel is open and active, refresh its details
  if (state.selectedTile) {
    inspectTile(state.selectedTile.x, state.selectedTile.y);
  }
}

// ----------------------------------------------------
// UI INTERACTION & QUEUE MGMT
// ----------------------------------------------------
function switchQueueTab(tab) {
  state.activeQueueTab = tab;
  document.getElementById('tab-critical').classList.toggle('active', tab === 'critical');
  document.getElementById('tab-review').classList.toggle('active', tab === 'review');
  renderQueues();
}

function updateQueueUI() {
  const criticalTickets = state.escalationAgent.criticalQueue;
  const reviewTickets = state.escalationAgent.reviewQueue;
  
  document.getElementById('alert-count').textContent = `${criticalTickets.filter(t => t.status === 'UNRESOLVED').length} CRITICAL`;
  document.getElementById('review-count').textContent = `${reviewTickets.filter(t => t.status === 'UNRESOLVED').length} REVIEW`;

  renderQueues();
}

function renderQueues() {
  const container = document.getElementById('alert-queue');
  const tickets = state.activeQueueTab === 'critical' 
    ? state.escalationAgent.criticalQueue 
    : state.escalationAgent.reviewQueue;

  if (tickets.length === 0) {
    container.innerHTML = '<div class="empty-state">No tickets in this queue.</div>';
    return;
  }

  container.innerHTML = '';
  // Render newest tickets first
  [...tickets].reverse().forEach(ticket => {
    const report = ticket.report;
    const item = document.createElement('div');
    item.className = `alert-item ${state.activeQueueTab} ${ticket.status.toLowerCase()}`;
    item.onclick = () => openAlertModal(ticket.id);
    
    const severityLabel = report.severity;
    const confidencePct = `${(report.confidence * 100).toFixed(0)}%`;
    
    item.innerHTML = `
      <div class="alert-item-header">
        <span class="alert-title">${ticket.id} (${report.x}, ${report.y})</span>
        <span class="alert-time">${ticket.status}</span>
      </div>
      <div class="alert-details">
        Forest ➔ ${report.currentState} detected. Area estimate: <strong>${report.affectedArea} Hectares</strong>.
      </div>
      <div class="alert-meta">
        <span class="alert-severity ${severityLabel.toLowerCase()}">SEVERITY: ${severityLabel}</span>
        <span class="alert-conf">CONF: ${confidencePct}</span>
      </div>
    `;
    container.appendChild(item);
  });
}

function handleCellClick(x, y) {
  if (state.currentBrushMode === 'inspect') {
    inspectTile(x, y);
  } else if (state.currentBrushMode === 'deforest') {
    applyManualDeforestation(x, y);
  }
}

// Interactive deforest brush
function applyManualDeforestation(x, y) {
  const tile = state.feedAgent.grid[y][x];
  const currentPass = state.feedAgent.currentPass;
  
  // Cut down the forest: update history for the current and future passes to Bare Soil
  for (let pass = currentPass; pass <= state.feedAgent.maxPasses; pass++) {
    tile.history[pass - 1] = 'Bare Soil';
  }
  
  logTelemetry('Feed', `🪓 HUMAN INTERVENTION: Deforestation brush applied at (${x}, ${y}) during Pass ${currentPass}.`, 'warning');
  
  // Visual re-draw on main canvas
  state.feedAgent.drawTileToContext(bufferCtx, x, y, 'Bare Soil', tile.noiseSeed);
  mapCtx.drawImage(bufferCanvas, 0, 0, 64, 64, x * state.tileSize, y * state.tileSize, state.tileSize, state.tileSize);
  
  // Redraw borders
  mapCtx.strokeStyle = 'rgba(255,255,255,0.08)';
  mapCtx.strokeRect(x * state.tileSize, y * state.tileSize, state.tileSize, state.tileSize);

  // Run pipeline immediately on this tile
  const record = state.baselineAgent.classify(x, y, bufferCtx);
  
  // Run Watcher check
  const expected = state.baselineAgent.getExpectedState(x, y);
  if (expected === 'Forest') {
    const signal = {
      x, y,
      expectedState: expected,
      currentState: 'Bare Soil',
      confidence: record.confidence,
      changeType: 'logging_fire_clearance',
      timestamp: Date.now()
    };
    
    logTelemetry('Watcher', `🚨 DEFORESTATION DETECTED at (${x}, ${y}): Forest ➔ Bare Soil (100% human-induced)`, 'watcher');
    
    // Highlight overlay cell
    const cell = document.getElementById(`cell-${x}-${y}`);
    cell.classList.add('alerted');
    
    // Trigger Triage
    const report = state.triageAgent.triageSignal(signal, [signal]);
    
    // Trigger Escalation
    state.escalationAgent.routeReport(report);
    
    updateQueueUI();
  }

  // Auto-inspect the deforested tile
  inspectTile(x, y);
}

// ----------------------------------------------------
// DETAILED INSPECTOR & CUSTOM CANVAS CHART
// ----------------------------------------------------
function inspectTile(x, y) {
  state.selectedTile = { x, y };
  
  // UI selection border
  document.querySelectorAll('.grid-cell-overlay').forEach(c => c.classList.remove('inspected'));
  document.getElementById(`cell-${x}-${y}`).classList.add('inspected');

  // Toggle visible cards
  document.getElementById('inspector-empty-state').classList.add('hidden');
  const detailsEl = document.getElementById('inspector-details');
  detailsEl.classList.remove('hidden');

  // Read data
  const tile = state.feedAgent.grid[y][x];
  const history = state.baselineAgent.tileHistory[`${x},${y}`];
  if (!history || history.length === 0) return;

  const currentRecord = history[history.length - 1];
  const expected = state.baselineAgent.getExpectedState(x, y);

  // Update text values
  document.getElementById('inspect-coords').textContent = `TILE [${x}, ${y}]`;
  
  const stateEl = document.getElementById('inspect-state');
  stateEl.textContent = currentRecord.predictedClass.toUpperCase();
  stateEl.className = `stat-val ${getStateColorClass(currentRecord.predictedClass)}`;

  document.getElementById('inspect-confidence').textContent = `${(currentRecord.confidence * 100).toFixed(1)}%`;
  document.getElementById('inspect-expected').textContent = expected.toUpperCase();

  // Draw tile preview
  state.feedAgent.drawTileToContext(previewCtx, x, y, currentRecord.predictedClass, tile.noiseSeed);

  // Render class probabilities
  renderProbabilityBars(currentRecord.probabilities);

  // Render classification history chart
  drawHistoryChart(history);

  // Check triage diagnostics
  const diagnosticsEl = document.getElementById('triage-diagnostics');
  const reportBox = document.getElementById('triage-report');
  
  // Find ticket associated with this tile
  const tickets = [...state.escalationAgent.criticalQueue, ...state.escalationAgent.reviewQueue];
  const activeTicket = tickets.find(t => t.report.x === x && t.report.y === y);

  if (activeTicket) {
    diagnosticsEl.classList.remove('hidden');
    reportBox.className = `triage-report-box ${activeTicket.status.toLowerCase()}`;
    reportBox.innerHTML = `
      <strong>Incident ${activeTicket.id}:</strong><br>
      Severity: <strong>${activeTicket.report.severity}</strong><br>
      Diagnosis: ${activeTicket.report.causeDiagnosis}
    `;
  } else {
    diagnosticsEl.classList.remove('hidden');
    reportBox.className = 'triage-report-box stable';
    reportBox.innerHTML = `No change anomalies active. Land cover matches expected baseline model.`;
  }
}

function closeInspector() {
  state.selectedTile = null;
  document.getElementById('inspector-empty-state').classList.remove('hidden');
  document.getElementById('inspector-details').classList.add('hidden');
  document.querySelectorAll('.grid-cell-overlay').forEach(c => c.classList.remove('inspected'));
}

function getStateColorClass(cls) {
  switch (cls) {
    case 'Forest': return 'text-success';
    case 'Water': return 'text-cyan';
    case 'Bare Soil': return 'text-danger';
    case 'Agriculture': return 'text-warning';
    default: return 'text-secondary';
  }
}

function renderProbabilityBars(probs) {
  const container = document.getElementById('prob-bars');
  container.innerHTML = '';
  
  const classColors = {
    'Forest': 'var(--neon-green)',
    'Herbaceous': '#74c69d',
    'Bare Soil': 'var(--neon-red)',
    'Agriculture': 'var(--neon-orange)',
    'Urban': '#e0e0e0',
    'Water': 'var(--neon-cyan)'
  };

  // Sort classes by probability value
  const sortedProbs = Object.entries(probs).sort((a, b) => b[1] - a[1]);

  sortedProbs.forEach(([cls, val]) => {
    const row = document.createElement('div');
    row.className = 'prob-row';
    row.innerHTML = `
      <div class="prob-info">
        <span class="prob-lbl">${cls}</span>
        <span class="prob-val">${(val * 100).toFixed(1)}%</span>
      </div>
      <div class="prob-bar-container">
        <div class="prob-bar-fill" style="width: ${val * 100}%; background-color: ${classColors[cls]}"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

// Draw a beautiful custom history line graph on Canvas
function drawHistoryChart(history) {
  const canvas = document.getElementById('history-chart');
  
  // Set explicit dimensions for crisp rendering
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * window.devicePixelRatio;
  canvas.height = rect.height * window.devicePixelRatio;
  
  const ctx = canvas.getContext('2d');
  ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  
  const width = rect.width;
  const height = rect.height;
  
  ctx.clearRect(0, 0, width, height);

  // Layout parameters
  const paddingLeft = 30;
  const paddingRight = 15;
  const paddingTop = 15;
  const paddingBottom = 20;
  
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  // Grid lines (y-axis: 0%, 50%, 100%)
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  
  const yVals = [0.0, 0.5, 1.0];
  yVals.forEach(yVal => {
    const y = paddingTop + chartHeight * (1.0 - yVal);
    ctx.beginPath();
    ctx.moveTo(paddingLeft, y);
    ctx.lineTo(width - paddingRight, y);
    ctx.stroke();

    // Labels
    ctx.fillStyle = 'var(--text-muted)';
    ctx.font = '8px "JetBrains Mono"';
    ctx.textAlign = 'right';
    ctx.fillText(`${(yVal * 100)}%`, paddingLeft - 5, y + 3);
  });

  const numPasses = 5;
  const xPoints = [];
  
  // Draw X Axis labels (Pass 1 to 5)
  for (let i = 0; i < numPasses; i++) {
    const x = paddingLeft + (chartWidth / (numPasses - 1)) * i;
    xPoints.push(x);
    
    ctx.fillStyle = 'var(--text-muted)';
    ctx.font = '8px "JetBrains Mono"';
    ctx.textAlign = 'center';
    ctx.fillText(`P${i+1}`, x, height - 5);
  }

  // Class color mapping
  const classColors = {
    'Forest': 'var(--neon-green)',
    'Herbaceous': '#74c69d',
    'Bare Soil': 'var(--neon-red)',
    'Agriculture': 'var(--neon-orange)',
    'Urban': '#e0e0e0',
    'Water': 'var(--neon-cyan)'
  };

  // Plot history points
  const points = [];
  history.forEach((record, index) => {
    if (index >= numPasses) return;
    const x = xPoints[index];
    const y = paddingTop + chartHeight * (1.0 - record.confidence);
    points.push({ x, y, record });
  });

  // Draw connecting line
  if (points.length > 1) {
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();
  }

  // Draw node points
  points.forEach(pt => {
    ctx.fillStyle = classColors[pt.record.predictedClass] || 'var(--text-secondary)';
    ctx.shadowBlur = 4;
    ctx.shadowColor = ctx.fillStyle;
    
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.shadowBlur = 0; // Reset shadow
    
    // Outer white ring
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
    ctx.stroke();
  });
}

// ----------------------------------------------------
// MODAL DIALOG CONTROLS
// ----------------------------------------------------
let activeTicketId = null;

function openAlertModal(ticketId) {
  activeTicketId = ticketId;
  const tickets = [...state.escalationAgent.criticalQueue, ...state.escalationAgent.reviewQueue];
  const ticket = tickets.find(t => t.id === ticketId);
  if (!ticket) return;

  const report = ticket.report;
  
  // Set modal details
  document.getElementById('modal-title').textContent = `${state.activeQueueTab === 'critical' ? '🔥 CRITICAL' : '⚠️ WARNING'} DEFORESTATION DETECTED`;
  document.getElementById('modal-coords').textContent = `Tile (${report.x}, ${report.y})`;
  document.getElementById('modal-severity').textContent = report.severity;
  
  const sevEl = document.getElementById('modal-severity');
  sevEl.className = `val ${report.severity === 'HIGH' ? 'text-danger' : 'text-warning'}`;
  
  document.getElementById('modal-area').textContent = `${report.affectedArea} Hectares`;
  document.getElementById('modal-confidence').textContent = `${(report.confidence * 100).toFixed(0)}%`;
  document.getElementById('modal-diagnosis').textContent = report.causeDiagnosis;

  // Render before/after visual comparison
  const canvasBefore = document.getElementById('modal-canvas-before');
  const canvasAfter = document.getElementById('modal-canvas-after');
  const tile = state.feedAgent.grid[report.y][report.x];

  // Before image (expected/historical baseline - Pass 1)
  state.feedAgent.drawTileToContext(canvasBefore.getContext('2d'), report.x, report.y, report.expectedState, tile.noiseSeed);
  document.getElementById('modal-before-class').textContent = report.expectedState;
  document.getElementById('modal-before-class').className = `tile-class ${getStateColorClass(report.expectedState)}`;

  // After image (current anomalous pass)
  state.feedAgent.drawTileToContext(canvasAfter.getContext('2d'), report.x, report.y, report.currentState, tile.noiseSeed);
  document.getElementById('modal-after-class').textContent = report.currentState;
  document.getElementById('modal-after-class').className = `tile-class ${getStateColorClass(report.currentState)}`;

  // Set action button state
  const ackBtn = document.getElementById('modal-ack-btn');
  if (ticket.status === 'ACKNOWLEDGED') {
    ackBtn.textContent = 'ACKNOWLEDGED (DRONES DEPLOYED)';
    ackBtn.disabled = true;
    ackBtn.style.opacity = 0.5;
  } else {
    ackBtn.textContent = 'ACKNOWLEDGE & DEPLOY GROUND TRUTH';
    ackBtn.disabled = false;
    ackBtn.style.opacity = 1.0;
    ackBtn.onclick = () => acknowledgeAlert(ticketId);
  }

  // Open modal
  const dialog = document.getElementById('alert-modal');
  dialog.showModal();
}

function closeModal() {
  document.getElementById('alert-modal').close();
  activeTicketId = null;
}

function acknowledgeAlert(ticketId) {
  state.escalationAgent.acknowledge(ticketId);
  closeModal();
}

function handleAckUIUpdate({ ticket }) {
  // Find cell overlay and modify classes (remove flashing alerted)
  const cell = document.getElementById(`cell-${ticket.report.x}-${ticket.report.y}`);
  cell.classList.remove('alerted');
  
  updateQueueUI();
  
  // Refresh inspector if open
  if (state.selectedTile && state.selectedTile.x === ticket.report.x && state.selectedTile.y === ticket.report.y) {
    inspectTile(ticket.report.x, ticket.report.y);
  }
}

// Utility functions
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
}
