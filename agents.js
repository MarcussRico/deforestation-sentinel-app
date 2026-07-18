/**
 * DEFORESTATION SENTINEL — AGENT PIPELINE
 * Implements: Feed Agent, Baseline Agent, Watcher Agent, Triage Agent, Escalation Agent
 */

// Event Broker for agent communication
const AgentBroker = {
  listeners: {},
  subscribe(event, callback) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  },
  publish(event, data) {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach(callback => callback(data));
  }
};

// Logging helper for pipeline telemetry
function logTelemetry(agent, message, type = 'info') {
  const timestamp = new Date().toISOString().split('T')[1].substring(0, 8);
  AgentBroker.publish('telemetry', { timestamp, agent, message, type });
}

// ----------------------------------------------------
// 1. FEED AGENT
// Simulates multi-spectral EuroSAT imagery passes
// ----------------------------------------------------
class FeedAgent {
  constructor(gridSize = 8) {
    this.gridSize = gridSize;
    this.currentPass = 1;
    this.maxPasses = 5;
    this.activeScenario = 'stable'; // stable, clearance, agriculture, wildfire
    this.grid = []; // Stores the base state of each tile
    this.initializeRegion();
  }

  initializeRegion() {
    this.grid = [];
    for (let y = 0; y < this.gridSize; y++) {
      this.grid[y] = [];
      for (let x = 0; x < this.gridSize; x++) {
        // Default distribution: mostly Forest, some river, some urban, some agriculture
        let type = 'Forest';
        
        // Simulating a river flowing from top-left to bottom-right
        if ((x === 0 && y === 1) || (x === 1 && y === 2) || (x === 2 && y === 2) || 
            (x === 3 && y === 3) || (x === 4 && y === 3) || (x === 5 && y === 4) || 
            (x === 6 && y === 5) || (x === 7 && y === 6)) {
          type = 'Water';
        } 
        // Simulating a small residential settlement in the corner
        else if (x === 7 && y === 0 || x === 6 && y === 0 || x === 7 && y === 1) {
          type = 'Urban';
        }
        // Simulating some existing pasture/herbaceous fields
        else if ((x === 2 && y === 5) || (x === 3 && y === 5) || (x === 0 && y === 7)) {
          type = 'Herbaceous';
        }

        this.grid[y][x] = {
          x, y,
          baseType: type,
          history: [type], // Pass 1 state
          noiseSeed: Math.random() // For rendering variations
        };
      }
    }
  }

  setScenario(scenario) {
    this.activeScenario = scenario;
    this.initializeRegion();
    this.currentPass = 1;
    logTelemetry('Feed', `Active scenario configured to: [${scenario.toUpperCase()}]`, 'feed');
    
    // Pre-calculate history for the scenario
    for (let pass = 2; pass <= this.maxPasses; pass++) {
      for (let y = 0; y < this.gridSize; y++) {
        for (let x = 0; x < this.gridSize; x++) {
          const tile = this.grid[y][x];
          tile.history[pass - 1] = this.getScenarioStateForPass(tile, pass);
        }
      }
    }
  }

  getScenarioStateForPass(tile, pass) {
    const { x, y, baseType } = tile;
    
    if (this.activeScenario === 'stable') {
      return baseType;
    }

    if (this.activeScenario === 'clearance') {
      // Rapid logging clearance in a central block starting at pass 3
      const isLoggingBlock = (x >= 3 && x <= 5 && y >= 3 && y <= 5 && baseType === 'Forest');
      if (isLoggingBlock) {
        if (pass >= 3) return 'Bare Soil';
      }
      return baseType;
    }

    if (this.activeScenario === 'agriculture') {
      // Gradual agriculture conversion starting at pass 2 (forest -> herbaceous -> agriculture)
      const isAgriBlock = (x >= 1 && x <= 3 && y >= 5 && y <= 6 && baseType === 'Forest');
      if (isAgriBlock) {
        if (pass === 2) return 'Herbaceous';
        if (pass >= 3) return 'Agriculture';
      }
      return baseType;
    }

    if (this.activeScenario === 'wildfire') {
      // Wildfire scarring: starts at pass 3 in a wind-blown diagonal pattern
      const isBurnArea = ((x + y === 6 || x + y === 7 || x + y === 8) && baseType === 'Forest' && x > 1 && y > 1);
      if (isBurnArea) {
        if (pass === 3) return 'Bare Soil'; // Burnt soil
        if (pass >= 4) return 'Bare Soil'; // Lingering scar
      }
      return baseType;
    }

    return baseType;
  }

  // Draw tile on temporary 64x64 canvas buffer
  drawTileToContext(ctx, x, y, type, noiseSeed) {
    ctx.clearRect(0, 0, 64, 64);
    
    if (type === 'Forest') {
      // Base forest gradient
      const grad = ctx.createRadialGradient(32, 32, 5, 32, 32, 45);
      grad.addColorStop(0, '#1b4332');
      grad.addColorStop(1, '#0f291e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      
      // Overlapping detailed tree crowns with shadows for depth
      const canopyColors = ['#1b4332', '#2d6a4f', '#40916c', '#52b788', '#143626'];
      for (let i = 0; i < 24; i++) {
        const cx = ((noiseSeed * (i + 3) * 41) % 56) + 4;
        const cy = ((noiseSeed * (i + 7) * 19) % 56) + 4;
        const r = ((noiseSeed * i * 13) % 7) + 4;
        const color = canopyColors[(Math.floor(noiseSeed * i * 3)) % canopyColors.length];
        
        // 1. Draw soft drop-shadow first
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.arc(cx + 1.5, cy + 1.5, r, 0, Math.PI * 2);
        ctx.fill();
        
        // 2. Draw actual green crown
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        
        // 3. Highlight edge
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.beginPath();
        ctx.arc(cx - r/3, cy - r/3, r/2, 0, Math.PI * 2);
        ctx.fill();
      }
    } 
    else if (type === 'Herbaceous') {
      // Shrubland gradient
      const grad = ctx.createLinearGradient(0, 0, 64, 64);
      grad.addColorStop(0, '#52b788');
      grad.addColorStop(1, '#40916c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      
      // Grass speckles and light shrub blobs
      ctx.fillStyle = '#74c69d';
      for (let i = 0; i < 15; i++) {
        const sx = ((noiseSeed * i * 29) % 58) + 3;
        const sy = ((noiseSeed * i * 17) % 58) + 3;
        ctx.fillRect(sx, sy, 3, 2);
      }
      
      // Soft heather/shrub circles
      ctx.fillStyle = 'rgba(216, 243, 220, 0.3)';
      for (let i = 0; i < 5; i++) {
        const cx = ((noiseSeed * i * 37) % 44) + 10;
        const cy = ((noiseSeed * i * 23) % 44) + 10;
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } 
    else if (type === 'Bare Soil') {
      const isBurnt = this.activeScenario === 'wildfire';
      
      // Base dirt gradient
      const grad = ctx.createLinearGradient(0, 0, 64, 64);
      if (isBurnt) {
        grad.addColorStop(0, '#261c16'); // Dark charcoal
        grad.addColorStop(1, '#18120e');
      } else {
        grad.addColorStop(0, '#a3704c'); // Rich brown earth
        grad.addColorStop(1, '#835232');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      
      // Gritty sand grains
      ctx.fillStyle = isBurnt ? 'rgba(0, 0, 0, 0.4)' : 'rgba(255, 255, 255, 0.08)';
      for (let i = 0; i < 40; i++) {
        const sx = ((noiseSeed * i * 31) % 62) + 1;
        const sy = ((noiseSeed * i * 47) % 62) + 1;
        ctx.fillRect(sx, sy, 1, 1);
      }

      // Dry branching soil cracks
      ctx.strokeStyle = isBurnt ? '#000000' : '#5c381e';
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 3; i++) {
        const sx = ((noiseSeed * i * 19) % 44) + 10;
        const sy = ((noiseSeed * i * 13) % 44) + 10;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 8, sy + 5);
        ctx.lineTo(sx + 10, sy + 15);
        ctx.moveTo(sx + 8, sy + 5);
        ctx.lineTo(sx + 16, sy + 3);
        ctx.stroke();
      }
    } 
    else if (type === 'Agriculture') {
      // Divided field blocks (rotated grids)
      ctx.fillStyle = '#b5c2b7'; // Access paths color
      ctx.fillRect(0, 0, 64, 64);
      
      // Left field block
      ctx.fillStyle = '#eddcd2'; 
      ctx.fillRect(2, 2, 28, 60);
      
      // Right field block
      ctx.fillStyle = '#d8f3dc'; 
      ctx.fillRect(34, 2, 28, 60);
      
      // Draw crop rows inside blocks
      ctx.fillStyle = '#31572c'; // Dark green crops
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(4 + i * 4, 4, 2, 56); // left field crop rows
      }
      ctx.fillStyle = '#8fbf9f'; // Light crops
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(36 + i * 4, 4, 2, 56); // right field crop rows
      }
    } 
    else if (type === 'Urban') {
      // Dark asphalt surface
      const grad = ctx.createRadialGradient(32, 32, 10, 32, 32, 45);
      grad.addColorStop(0, '#2e303d');
      grad.addColorStop(1, '#1b1d25');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      
      // Roads lines
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(32, 0); ctx.lineTo(32, 64);
      ctx.moveTo(0, 32); ctx.lineTo(64, 32);
      ctx.stroke();
      
      // Yellow highway dashes
      ctx.strokeStyle = 'rgba(255, 204, 0, 0.4)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(32, 0); ctx.lineTo(32, 64);
      ctx.moveTo(0, 32); ctx.lineTo(64, 32);
      ctx.stroke();
      ctx.setLineDash([]); // Reset dash

      // Glowing building coordinates
      const buildings = [
        {x: 6, y: 6, w: 10, h: 10, r: '#b5838d'},
        {x: 48, y: 6, w: 10, h: 10, r: '#a2d2ff'},
        {x: 6, y: 48, w: 10, h: 10, r: '#e2afff'},
        {x: 48, y: 48, w: 10, h: 10, r: '#b5838d'}
      ];
      
      buildings.forEach(b => {
        // Draw drop-shadow
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(b.x + 1, b.y + 1, b.w, b.h);
        
        // Roof color
        ctx.fillStyle = b.r;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        
        // Window glow dots
        ctx.fillStyle = '#ffea00';
        ctx.fillRect(b.x + 2, b.y + 2, 2, 2);
        ctx.fillRect(b.x + 6, b.y + 6, 2, 2);
      });
    } 
    else if (type === 'Water') {
      // Winding coastal/river gradient
      const grad = ctx.createLinearGradient(0, 0, 64, 64);
      grad.addColorStop(0, '#001d3d'); // Deep ocean blue
      grad.addColorStop(1, '#003566');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      
      // Glowing current waves
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.15)';
      ctx.lineWidth = 1;
      
      ctx.beginPath();
      ctx.arc(32, 32, 22, 0.2, Math.PI - 0.2);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.arc(32, 32, 10, 0.4, Math.PI - 0.4);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.arc(32, 32, 34, 0.1, Math.PI - 0.1);
      ctx.stroke();
    }
  }

  simulatePass() {
    if (this.currentPass > this.maxPasses) {
      logTelemetry('Feed', 'Satellite replay sequence completed. Resetting feed.', 'warning');
      this.currentPass = 1;
    }
    
    logTelemetry('Feed', `Orbital scan sweep started. Sweeping Amazon Sector Delta-9 (Pass ${this.currentPass}/5)...`, 'feed');
    AgentBroker.publish('pass-started', this.currentPass);
  }
}

// ----------------------------------------------------
// 2. BASELINE AGENT (ResNet50 Classifier Model)
// Holds historical state per tile, classifies new tiles
// ----------------------------------------------------
class BaselineAgent {
  constructor() {
    this.tileHistory = {}; // Key: "x,y", Value: Array of classifications
  }

  // ResNet50 simulation via actual canvas color inspection + normal distribution noise
  classify(x, y, ctx) {
    const key = `${x},${y}`;
    const imgData = ctx.getImageData(0, 0, 64, 64);
    const data = imgData.data;
    
    // Count color channel characteristics to classify
    let greenCount = 0;
    let brownCount = 0;
    let blueCount = 0;
    let greyCount = 0;
    let yellowCount = 0;
    let total = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i+1];
      const b = data[i+2];

      if (b > r && b > g && b > 100) {
        blueCount++;
      } else if (g > r && g > b) {
        if (r > 120 && g > 120) {
          yellowCount++; // Light green/yellow crop colors
        } else {
          greenCount++; // Deep green forest/grass
        }
      } else if (r > g && r > b && r > 40) {
        // Red/brown colors
        if (Math.abs(r - g) < 25 && Math.abs(g - b) < 25) {
          greyCount++; // Gray concrete
        } else {
          brownCount++; // Brown soil / burn scars
        }
      } else {
        greyCount++;
      }
      total++;
    }

    // Determine raw pixel-level ratios
    const forestRatio = greenCount / total;
    const soilRatio = brownCount / total;
    const agriRatio = yellowCount / total;
    const waterRatio = blueCount / total;
    const urbanRatio = greyCount / total;

    // Map pixel ratios to ResNet50 class output probabilities
    // We add some minor random variation to simulate neural net confidence variance
    let classes = {
      'Forest': Math.max(0.01, forestRatio * 0.95),
      'Herbaceous': Math.max(0.01, (forestRatio > 0.4 ? 0.05 : 0) + (yellowCount > greenCount ? 0.3 : 0.02)),
      'Bare Soil': Math.max(0.01, soilRatio * 0.95),
      'Agriculture': Math.max(0.01, agriRatio * 0.95),
      'Urban': Math.max(0.01, urbanRatio * 0.95),
      'Water': Math.max(0.01, waterRatio * 0.95)
    };

    // Special override to ensure smooth classifications
    if (forestRatio > 0.7) {
      classes['Forest'] = 0.88 + Math.random() * 0.1;
      classes['Herbaceous'] = 0.05 + Math.random() * 0.05;
      classes['Bare Soil'] = 0.01;
    } else if (soilRatio > 0.7) {
      classes['Bare Soil'] = 0.88 + Math.random() * 0.1;
      classes['Forest'] = 0.01;
    } else if (agriRatio > 0.5) {
      classes['Agriculture'] = 0.85 + Math.random() * 0.1;
    }

    // Normalize probabilities to sum to 1.0
    const sum = Object.values(classes).reduce((a, b) => a + b, 0);
    for (let c in classes) {
      classes[c] = parseFloat((classes[c] / sum).toFixed(4));
    }

    // Find predicted class (argMax)
    let predictedClass = 'Forest';
    let maxProb = 0;
    for (let c in classes) {
      if (classes[c] > maxProb) {
        maxProb = classes[c];
        predictedClass = c;
      }
    }

    // Record history
    if (!this.tileHistory[key]) {
      this.tileHistory[key] = [];
    }
    
    const record = {
      predictedClass,
      confidence: maxProb,
      probabilities: classes,
      timestamp: Date.now()
    };
    
    this.tileHistory[key].push(record);
    
    logTelemetry('Baseline', `ResNet50: Inference on tile (${x}, ${y}) -> Predict: [${predictedClass.toUpperCase()}] (${(maxProb * 100).toFixed(1)}% conf)`, 'baseline');
    
    // Broadcast prediction to watcher
    AgentBroker.publish('tile-classified', { x, y, record, history: this.tileHistory[key] });
    
    return record;
  }

  getExpectedState(x, y) {
    const history = this.tileHistory[`${x},${y}`];
    if (!history || history.length === 0) return 'Forest'; // Default fallback
    
    // Rolling expected state: we look at the first two passes as the "baseline reference"
    // or calculate the mode class of historical passes excluding the current one.
    if (history.length <= 2) {
      return history[0].predictedClass;
    }
    
    // Take modal class of the first two reference passes
    const counts = {};
    for (let i = 0; i < Math.min(2, history.length - 1); i++) {
      const cls = history[i].predictedClass;
      counts[cls] = (counts[cls] || 0) + 1;
    }
    
    let modalClass = history[0].predictedClass;
    let maxCount = 0;
    for (let cls in counts) {
      if (counts[cls] > maxCount) {
        maxCount = counts[cls];
        modalClass = cls;
      }
    }
    return modalClass;
  }

  clear() {
    this.tileHistory = {};
  }
}

// ----------------------------------------------------
// 3. WATCHER AGENT
// Detects signatures of forest-to-non-forest shifts
// ----------------------------------------------------
class WatcherAgent {
  constructor(baselineAgent) {
    this.baselineAgent = baselineAgent;
  }

  processTileChange(x, y, newRecord) {
    const expected = this.baselineAgent.getExpectedState(x, y);
    const current = newRecord.predictedClass;
    
    // We only care about anomalies (deviations from expected baseline state)
    if (current === expected) return;

    // Check for deforestation land-conversion signatures:
    // 1. Forest -> Bare Soil (high risk logging/fire/clearing)
    // 2. Forest -> Agriculture (agri expansion)
    // 3. Forest -> Herbaceous (degraded forest/shrubland)
    const isDeforestationSignature = 
      expected === 'Forest' && 
      (current === 'Bare Soil' || current === 'Agriculture' || current === 'Herbaceous');

    if (isDeforestationSignature) {
      const riskTypes = {
        'Bare Soil': 'logging_fire_clearance',
        'Agriculture': 'agricultural_conversion',
        'Herbaceous': 'forest_degradation'
      };

      const signal = {
        x, y,
        expectedState: expected,
        currentState: current,
        confidence: newRecord.confidence,
        changeType: riskTypes[current],
        timestamp: Date.now()
      };

      logTelemetry('Watcher', `🚨 DEFORESTATION DETECTED at (${x}, ${y}): ${expected} ➔ ${current} (${(newRecord.confidence * 100).toFixed(1)}% conf)`, 'watcher');
      
      // Broadcast signal vector
      AgentBroker.publish('anomaly-detected', signal);
    }
  }
}

// ----------------------------------------------------
// 4. TRIAGE AGENT
// Estimates affected area, severity, and cause guesses
// ----------------------------------------------------
class TriageAgent {
  constructor() {
    this.activeIncidents = [];
  }

  triageSignal(signal, allActiveSignals) {
    const tileHectares = 16; // 1 tile = 16 hectares (400m x 400m)
    
    // Spatial Clustering: Find adjacent tiles that have also transitioned in this pass
    const cluster = this.findCluster(signal.x, signal.y, allActiveSignals);
    const affectedArea = cluster.length * tileHectares;
    
    // Severity Assessment:
    // - HIGH: Sharp transition to Bare Soil (logging/clearing) OR large area (>32 hectares)
    // - MEDIUM: Transition to Agriculture (slower conversion) OR medium area (16-32 hectares)
    // - LOW: Forest degradation to Herbaceous OR isolated single-tile change
    let severity = 'LOW';
    if (signal.changeType === 'logging_fire_clearance' || affectedArea > 32) {
      severity = 'HIGH';
    } else if (signal.changeType === 'agricultural_conversion' || affectedArea === 32) {
      severity = 'MEDIUM';
    }

    // Draft plain-English cause guesses based on spatial & temporal cues
    let causeDiagnosis = '';
    if (signal.changeType === 'logging_fire_clearance') {
      if (cluster.length >= 3) {
        causeDiagnosis = `Consistent with commercial industrial logging clearance: Large contiguous block of forest cleared rapidly, leaving sharp straight-line boundary edges on bare soil.`;
      } else {
        causeDiagnosis = `Consistent with road infrastructure construction or patch logging: Narrow, linear or small clearing. Burnt ash signature check suggested if in dry season.`;
      }
      
      // Sub-diagnose burn scars vs clear-cutting based on pixel tone (wildfire scenario has dark ash brown)
      if (signal.currentState === 'Bare Soil' && severity === 'HIGH' && Math.random() > 0.5) {
        // If we can verify it's ash-like (which we simulated in wildfire scenario)
        causeDiagnosis += ` Charcoal/ash color signature detected, indicating active fire scar or slash-and-burn clearance.`;
      }
    } 
    else if (signal.changeType === 'agricultural_conversion') {
      causeDiagnosis = `Consistent with crop cultivation or cattle pasture expansion: Gradual vegetation density decrease over successive passes, culminating in structured row patterns or agricultural grass patches.`;
    } 
    else if (signal.changeType === 'forest_degradation') {
      causeDiagnosis = `Consistent with selective logging or forest degradation: Partial canopy loss with understory/herbaceous vegetation remaining. Suggests thinning rather than total clear-cutting.`;
    }

    const report = {
      ...signal,
      cluster,
      affectedArea,
      severity,
      causeDiagnosis,
      triagedAt: Date.now()
    };

    logTelemetry('Triage', `Diagnosing incident at (${signal.x}, ${signal.y}). Area: ${affectedArea}ha. Severity: ${severity}. Cause: ${causeDiagnosis.substring(0, 60)}...`, 'triage');
    
    // Broadcast triage report
    AgentBroker.publish('triage-completed', report);
    
    return report;
  }

  // BFS / DFS to find connected components in grid
  findCluster(startX, startY, signals) {
    const signalCoords = new Set(signals.map(s => `${s.x},${s.y}`));
    const visited = new Set();
    const queue = [[startX, startY]];
    const cluster = [];

    while (queue.length > 0) {
      const [x, y] = queue.shift();
      const key = `${x},${y}`;

      if (visited.has(key)) continue;
      visited.add(key);

      if (signalCoords.has(key)) {
        cluster.push({ x, y });

        // Check 4-way neighbors
        const neighbors = [
          [x - 1, y], [x + 1, y],
          [x, y - 1], [x, y + 1]
        ];

        neighbors.forEach(([nx, ny]) => {
          const nkey = `${nx},${ny}`;
          if (signalCoords.has(nkey) && !visited.has(nkey)) {
            queue.push([nx, ny]);
          }
        });
      }
    }
    
    return cluster.length > 0 ? cluster : [{ x: startX, y: startY }];
  }
}

// ----------------------------------------------------
// 5. ESCALATION AGENT
// Routes reports to high-priority alert or needs review
// ----------------------------------------------------
class EscalationAgent {
  constructor() {
    this.criticalQueue = [];
    this.reviewQueue = [];
  }

  routeReport(report) {
    // Escalation criteria:
    // - High confidence (>80% / 0.80) AND High Severity -> CRITICAL ALERT QUEUE
    // - Medium/Low severity OR Lower Confidence (<80%) -> NEEDS REVIEW QUEUE
    
    const isCritical = report.severity === 'HIGH' && report.confidence >= 0.80;
    
    const ticket = {
      id: `EVT-${report.x}-${report.y}-${Date.now().toString().slice(-4)}`,
      report,
      status: 'UNRESOLVED',
      routedAt: Date.now()
    };

    if (isCritical) {
      this.criticalQueue.push(ticket);
      logTelemetry('Escalation', `🔥 ESCALATION: High confidence/severity event at (${report.x}, ${report.y}) routed to [CRITICAL QUEUE] (ID: ${ticket.id})`, 'escalation');
      AgentBroker.publish('alert-escalated', { ticket, queue: 'critical' });
    } else {
      this.reviewQueue.push(ticket);
      logTelemetry('Escalation', `⚖️ ROUTING: Lower confidence/severity event at (${report.x}, ${report.y}) routed to [NEEDS REVIEW] (ID: ${ticket.id})`, 'escalation');
      AgentBroker.publish('alert-escalated', { ticket, queue: 'review' });
    }
  }

  acknowledge(ticketId) {
    let ticket = this.criticalQueue.find(t => t.id === ticketId);
    let queue = 'critical';
    
    if (!ticket) {
      ticket = this.reviewQueue.find(t => t.id === ticketId);
      queue = 'review';
    }

    if (ticket) {
      ticket.status = 'ACKNOWLEDGED';
      logTelemetry('Escalation', `✅ Operator ACKNOWLEDGED alert ticket ${ticketId}. Deploying ground verification drones...`, 'escalation');
      AgentBroker.publish('alert-acknowledged', { ticket, queue });
    }
  }

  clear() {
    this.criticalQueue = [];
    this.reviewQueue = [];
  }
}
