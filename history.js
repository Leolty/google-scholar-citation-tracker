// Load font settings on page load
function loadFontSettings() {
  chrome.storage.local.get(['mainFont', 'numberFont'], (data) => {
    if (data.mainFont) {
      document.documentElement.style.setProperty('--main-font-family', data.mainFont);
    }
    if (data.numberFont) {
      document.documentElement.style.setProperty('--number-font-family', data.numberFont);
    }
  });
}

// DOM elements
const historyTableBody = document.getElementById('historyTableBody');
const addEntryBtn = document.getElementById('addEntryBtn');
const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const clearBtn = document.getElementById('clearBtn');
const editModal = document.getElementById('editModal');
const importModal = document.getElementById('importModal');
const editForm = document.getElementById('editForm');
const statusEl = document.getElementById('status');
const pageSizeSelect = document.getElementById('pageSize');
const paginationInfo = document.getElementById('paginationInfo');
const pageNumbers = document.getElementById('pageNumbers');
const prevPageBtn = document.getElementById('prevPage');
const nextPageBtn = document.getElementById('nextPage');

// Current editing entry
let currentEditingIndex = -1;

// Pagination state
let currentPage = 1;
let pageSize = 10;
let totalEntries = 0;
let allHistory = [];

// Load and display history
function loadHistory() {
  chrome.storage.local.get(['citationHistory'], (data) => {
    const history = data.citationHistory || [];
    allHistory = [...history].sort((a, b) => b.timestamp - a.timestamp);
    totalEntries = allHistory.length;
    
    if (totalEntries === 0) {
      historyTableBody.innerHTML = '<tr><td colspan="4" class="no-data">No citation history found</td></tr>';
      updatePaginationInfo();
      return;
    }
    
    renderCurrentPage();
    updatePaginationInfo();
    updatePaginationNav();
  });
}

// Render current page
function renderCurrentPage() {
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const pageData = allHistory.slice(startIndex, endIndex);
  
  // Clear table
  historyTableBody.innerHTML = '';
  
  // Add rows
  pageData.forEach((entry, displayIndex) => {
    const date = new Date(entry.timestamp);
    const dateStr = date.toLocaleDateString();
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    // Calculate the actual index in the allHistory array
    const actualIndex = startIndex + displayIndex;
    
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${dateStr}</td>
      <td class="date-time">${timeStr}</td>
      <td class="citation-count"><a href="#" data-action="edit" data-index="${actualIndex}" title="Edit" style="text-decoration:none;color:inherit;">${entry.count}</a></td>
      <td class="actions">
        <button class="action-btn edit" data-action="edit" data-index="${actualIndex}" title="Edit">✏️</button>
        <button class="action-btn delete" data-action="delete" data-index="${actualIndex}" title="Delete">🗑️</button>
      </td>
    `;
    historyTableBody.appendChild(row);
  });
}

// Update pagination info
function updatePaginationInfo() {
  const startIndex = totalEntries === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIndex = Math.min(currentPage * pageSize, totalEntries);
  paginationInfo.textContent = `Showing ${startIndex}-${endIndex} of ${totalEntries} entries`;
}

// Update pagination navigation
function updatePaginationNav() {
  const totalPages = Math.ceil(totalEntries / pageSize);
  
  // Update previous/next buttons
  prevPageBtn.disabled = currentPage === 1;
  nextPageBtn.disabled = currentPage === totalPages || totalPages === 0;
  
  // Update page numbers
  pageNumbers.innerHTML = '';
  
  if (totalPages <= 7) {
    // Show all page numbers
    for (let i = 1; i <= totalPages; i++) {
      createPageNumber(i);
    }
  } else {
    // Show first page, ellipsis, current-1, current, current+1, ellipsis, last page
    createPageNumber(1);
    
    if (currentPage > 3) {
      const ellipsis = document.createElement('span');
      ellipsis.textContent = '...';
      ellipsis.style.padding = '6px';
      pageNumbers.appendChild(ellipsis);
    }
    
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    
    for (let i = start; i <= end; i++) {
      createPageNumber(i);
    }
    
    if (currentPage < totalPages - 2) {
      const ellipsis = document.createElement('span');
      ellipsis.textContent = '...';
      ellipsis.style.padding = '6px';
      pageNumbers.appendChild(ellipsis);
    }
    
    if (totalPages > 1) {
      createPageNumber(totalPages);
    }
  }
}

// Create page number button
function createPageNumber(pageNum) {
  const pageBtn = document.createElement('button');
  pageBtn.className = `page-number${pageNum === currentPage ? ' current' : ''}`;
  pageBtn.textContent = pageNum;
  pageBtn.addEventListener('click', () => goToPage(pageNum));
  pageNumbers.appendChild(pageBtn);
}

// Go to specific page
function goToPage(pageNum) {
  const totalPages = Math.ceil(totalEntries / pageSize);
  if (pageNum >= 1 && pageNum <= totalPages) {
    currentPage = pageNum;
    renderCurrentPage();
    updatePaginationInfo();
    updatePaginationNav();
  }
}

// Show status message
function showStatus(message, type = 'success') {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
  statusEl.style.display = 'block';
  
  setTimeout(() => {
    statusEl.style.display = 'none';
  }, 4000);
}

// Edit entry
function editEntry(index) {
  // Use the allHistory array which is already sorted for display
  const entry = allHistory[index];
  
  if (!entry) return;
  
  // Find the real index in the storage (which is sorted by timestamp ascending)
  chrome.storage.local.get(['citationHistory'], (data) => {
    const history = data.citationHistory || [];
    const realIndex = history.findIndex(h => 
      h.timestamp === entry.timestamp && 
      h.count === entry.count
    );
    
    currentEditingIndex = realIndex;
    
    const date = new Date(entry.timestamp);
    const dateStr = date.toISOString().split('T')[0];
    const timeStr = date.toTimeString().slice(0, 5);
    
    document.getElementById('editDate').value = dateStr;
    document.getElementById('editTime').value = timeStr;
    document.getElementById('editCitations').value = entry.count;
    
    editModal.style.display = 'block';
  });
}

// Delete entry
function deleteEntry(index) {
  if (!confirm('Are you sure you want to delete this entry?')) return;
  
  // Use the allHistory array which is already sorted for display
  const entry = allHistory[index];
  
  if (!entry) return;
  
  chrome.storage.local.get(['citationHistory'], (data) => {
    const history = data.citationHistory || [];
    // Find the real index in the storage array
    const realIndex = history.findIndex(h => 
      h.timestamp === entry.timestamp && 
      h.count === entry.count
    );
    
    if (realIndex === -1) return;
    
    const updatedHistory = history.filter((_, i) => i !== realIndex);
    
    chrome.storage.local.set({ citationHistory: updatedHistory }, () => {
      loadHistory();
      showStatus('Entry deleted successfully');
    });
  });
}

// Add new entry
function addEntry() {
  currentEditingIndex = -1;
  
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const timeStr = now.toTimeString().slice(0, 5);
  
  document.getElementById('editDate').value = dateStr;
  document.getElementById('editTime').value = timeStr;
  document.getElementById('editCitations').value = '';
  
  editModal.style.display = 'block';
}

// Save entry (edit or add)
function saveEntry(formData) {
  const date = new Date(formData.date + 'T' + formData.time);
  const timestamp = date.getTime();
  const count = formData.citations.toString();
  
  chrome.storage.local.get(['citationHistory'], (data) => {
    let history = data.citationHistory || [];
    
    if (currentEditingIndex >= 0) {
      // Edit existing entry
      history[currentEditingIndex] = { count, timestamp };
    } else {
      // Add new entry
      history.push({ count, timestamp });
    }
    
    // Sort by timestamp
    history.sort((a, b) => a.timestamp - b.timestamp);
    
    chrome.storage.local.set({ citationHistory: history }, () => {
      loadHistory();
      showStatus(currentEditingIndex >= 0 ? 'Entry updated successfully' : 'Entry added successfully');
      editModal.style.display = 'none';
    });
  });
}

// Export history
function exportHistory() {
  chrome.storage.local.get(['citationHistory'], (data) => {
    const history = data.citationHistory || [];
    
    if (history.length === 0) {
      showStatus('No history to export', 'error');
      return;
    }
    
    const csvHeader = 'date,time,citations\n';
    const csvRows = history
      .sort((a, b) => a.timestamp - b.timestamp)
      .map(entry => {
        const d = new Date(entry.timestamp);
        const dateStr = d.toISOString().split('T')[0];
        const timeStr = d.toTimeString().slice(0, 8);
        const count = entry.count;
        return `${dateStr},${timeStr},${count}`;
      });
    const csv = csvHeader + csvRows.join('\n');
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `citation-history-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    showStatus('CSV exported successfully');
  });
}

// Import history
function importHistory() {
  const fileInput = document.getElementById('importFile');
  const file = fileInput.files[0];
  
  if (!file) {
    showStatus('Please select a file', 'error');
    return;
  }
  
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const text = e.target.result;
      const fileName = (file.name || '').toLowerCase();
      if (fileName.endsWith('.csv')) {
        const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
        if (lines.length <= 1) {
          showStatus('CSV has no data rows', 'error');
          return;
        }
        const header = lines[0].split(',').map(h => h.trim().toLowerCase());
        const idxDate = header.indexOf('date');
        const idxTime = header.indexOf('time');
        const idxTs = header.indexOf('timestamp'); // Keep for backward compatibility
        const idxCount = header.indexOf('citations');
        
        // Check for required columns - either new format (date+time) or old format (timestamp)
        if (idxCount === -1) {
          showStatus('CSV header must include "citations" column', 'error');
          return;
        }
        if (idxDate === -1 || idxTime === -1) {
          if (idxTs === -1) {
            showStatus('CSV header must include "date" and "time" columns (or "timestamp" for old format)', 'error');
            return;
          }
        }
        const parsed = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',');
          if (cols.length < header.length) continue;
          let timestamp;
          
          // Prefer new format (date + time) over old format (timestamp)
          if (idxDate !== -1 && idxTime !== -1) {
            const dateStr = cols[idxDate].trim();
            const timeStr = cols[idxTime].trim();
            const dt = new Date(`${dateStr}T${timeStr}`);
            const tsNum = dt.getTime();
            if (!Number.isFinite(tsNum)) continue;
            timestamp = tsNum;
          } else if (idxTs !== -1) {
            // Fallback to old timestamp format for backward compatibility
            const tsNum = Number(cols[idxTs].trim());
            if (!Number.isFinite(tsNum)) continue;
            timestamp = tsNum;
          } else {
            continue; // Skip row if no valid date/time info
          }
          
          const count = cols[idxCount].trim();
          if (count === '') continue;
          parsed.push({ timestamp, count });
        }
        if (parsed.length === 0) {
          showStatus('No valid rows found in CSV', 'error');
          return;
        }
        parsed.sort((a, b) => a.timestamp - b.timestamp);
        chrome.storage.local.set({ citationHistory: parsed }, () => {
          loadHistory();
          showStatus(`Imported ${parsed.length} entries from CSV successfully`);
          importModal.style.display = 'none';
          fileInput.value = '';
        });
      } else {
        const importData = JSON.parse(text);
        if (!importData.citationHistory || !Array.isArray(importData.citationHistory)) {
          showStatus('Invalid JSON format', 'error');
          return;
        }
        const validHistory = importData.citationHistory.filter(entry => 
          entry.count && entry.timestamp && !isNaN(entry.timestamp)
        );
        if (validHistory.length === 0) {
          showStatus('No valid entries found in JSON', 'error');
          return;
        }
        validHistory.sort((a, b) => a.timestamp - b.timestamp);
        chrome.storage.local.set({ citationHistory: validHistory }, () => {
          loadHistory();
          showStatus(`Imported ${validHistory.length} entries from JSON successfully`);
          importModal.style.display = 'none';
          fileInput.value = '';
        });
      }
    } catch (error) {
      showStatus('Error reading file: ' + error.message, 'error');
    }
  };
  reader.readAsText(file);
}

// Clear all history
function clearHistory() {
  // First confirmation
  if (!confirm('⚠️ WARNING: This will permanently delete ALL citation history!\n\nThis action cannot be undone. Are you sure you want to continue?')) {
    return;
  }
  
  // Second confirmation with different message
  if (!confirm('🔄 FINAL CONFIRMATION:\n\nYou are about to delete ALL citation history data.\n\nType "DELETE" to confirm (case sensitive):')) {
    return;
  }
  
  // Third confirmation - check if user typed "DELETE"
  const userInput = prompt('Please type "DELETE" to confirm deletion:');
  if (userInput !== 'DELETE') {
    showStatus('Deletion cancelled. History preserved.', 'info');
    return;
  }
  
  // Proceed with deletion
  chrome.storage.local.set({ citationHistory: [] }, () => {
    loadHistory();
    showStatus('All citation history has been permanently deleted.', 'success');
  });
}

// Theme management functions
function applyTheme(theme, hueShift = 0, depth = 100) {
  const root = document.documentElement;
  const themes = {
    amber: { primary: '#f59e0b', dark: '#d97706', light: '#fef7e0', bg2: '#fffbef' },
    azure: { primary: '#0ea5e9', dark: '#0284c7', light: '#e7f3ff', bg2: '#f8fafc' },
    emerald: { primary: '#059669', dark: '#047857', light: '#e6f7ed', bg2: '#f0fdf4' },
    amethyst: { primary: '#8b5cf6', dark: '#7c3aed', light: '#f0e6ff', bg2: '#faf5ff' },
    ruby: { primary: '#dc2626', dark: '#b91c1c', light: '#ffe6ea', bg2: '#fef2f2' },
    graphite: { primary: '#475569', dark: '#334155', light: '#e8edf3', bg2: '#f8fafc' },
    coral: { primary: '#f97316', dark: '#ea580c', light: '#ffe9e9', bg2: '#fff7ed' },
    indigo: { primary: '#4f46e5', dark: '#4338ca', light: '#f0e6ff', bg2: '#faf5ff' },
  };
  
  const t = themes[theme] || themes.amber;
  
  // Apply all color adjustments
  const adjustedColors = adjustThemeColors(t, hueShift, depth);
  
  root.style.setProperty('--primary-color', adjustedColors.primary);
  root.style.setProperty('--primary-dark', adjustedColors.dark);
  root.style.setProperty('--primary-light', adjustedColors.light);
  root.style.setProperty('--bg-secondary', adjustedColors.bg2);
}

// Simplified color adjustment function with hue and depth
function adjustThemeColors(themeColors, hueShift, depth) {
  const hueShiftAmount = hueShift; // degrees
  const depthFactor = depth / 100;
  
  // Helper function to adjust a single color
  function adjustColor(hex, isBackground = false) {
    // Convert hex to HSL
    const hsl = hexToHsl(hex);
    
    // Apply hue shift
    hsl.h = (hsl.h + hueShiftAmount + 360) % 360;
    
    // Apply depth adjustment (affects saturation and lightness)
    if (isBackground) {
      // For backgrounds, depth should make them slightly lighter when increased
      if (depthFactor > 1) {
        // Higher depth = slightly lighter backgrounds for better contrast
        hsl.l = Math.min(96, hsl.l + (depthFactor - 1) * 3);
        hsl.s = Math.max(0, hsl.s * (2 - depthFactor));
      } else {
        // Lower depth = slightly darker backgrounds
        hsl.l = Math.max(88, hsl.l * depthFactor);
        hsl.s = Math.min(100, hsl.s * (0.5 + depthFactor * 0.5));
      }
    } else {
      // For primary colors, depth affects both saturation and lightness
      hsl.s = Math.min(100, Math.max(0, hsl.s * depthFactor));
      if (depthFactor > 1) {
        // Higher depth = darker and more saturated
        hsl.l = Math.max(10, hsl.l * (2 - depthFactor));
      } else {
        // Lower depth = lighter and less saturated
        hsl.l = Math.min(70, hsl.l * (1 + (1 - depthFactor)));
      }
    }
    
    return hslToHex(hsl.h, hsl.s, hsl.l);
  }
  
  return {
    primary: adjustColor(themeColors.primary, false),
    dark: adjustColor(themeColors.dark, false),
    light: adjustColor(themeColors.light, true),
    bg2: adjustColor(themeColors.bg2, true)
  };
}

// Color conversion utilities
function hexToHsl(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const diff = max - min;
  const sum = max + min;
  const l = sum / 2;
  
  let h, s;
  
  if (diff === 0) {
    h = s = 0;
  } else {
    s = l > 0.5 ? diff / (2 - sum) : diff / sum;
    
    switch (max) {
      case r: h = (g - b) / diff + (g < b ? 6 : 0); break;
      case g: h = (b - r) / diff + 2; break;
      case b: h = (r - g) / diff + 4; break;
    }
    h /= 6;
  }
  
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
  h /= 360;
  s /= 100;
  l /= 100;
  
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h * 6) % 2 - 1));
  const m = l - c / 2;
  
  let r, g, b;
  
  if (0 <= h && h < 1/6) {
    r = c; g = x; b = 0;
  } else if (1/6 <= h && h < 2/6) {
    r = x; g = c; b = 0;
  } else if (2/6 <= h && h < 3/6) {
    r = 0; g = c; b = x;
  } else if (3/6 <= h && h < 4/6) {
    r = 0; g = x; b = c;
  } else if (4/6 <= h && h < 5/6) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }
  
  r = Math.round((r + m) * 255);
  g = Math.round((g + m) * 255);
  b = Math.round((b + m) * 255);
  
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
  // Load font settings first
  loadFontSettings();
  
  // Apply theme from storage for history page
  chrome.storage.local.get(['theme', 'themeHueShift', 'themeDepth'], (data) => {
    const theme = data.theme || 'amber';
    const hueShift = data.themeHueShift || 0;
    const depth = data.themeDepth || 100;
    applyTheme(theme, hueShift, depth);
  });
  loadHistory();
  
  // Add entry button
  addEntryBtn.addEventListener('click', addEntry);
  
  // Export button
  exportBtn.addEventListener('click', exportHistory);
  
  // Import button
  importBtn.addEventListener('click', () => {
    importModal.style.display = 'block';
  });
  
  // Clear button
  clearBtn.addEventListener('click', clearHistory);
  
  // Event delegation for edit and delete buttons
  historyTableBody.addEventListener('click', function(e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    
    const index = Number(btn.getAttribute('data-index'));
    const action = btn.getAttribute('data-action');
    
    if (action === 'edit') {
      editEntry(index);
    } else if (action === 'delete') {
      deleteEntry(index);
    }
  });
  
  // Edit form submission
  editForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const formData = {
      date: document.getElementById('editDate').value,
      time: document.getElementById('editTime').value,
      citations: document.getElementById('editCitations').value
    };
    
    if (!formData.date || !formData.time || !formData.citations) {
      showStatus('Please fill in all fields', 'error');
      return;
    }
    
    saveEntry(formData);
  });
  
  // Modal close buttons
  document.querySelectorAll('.close').forEach(btn => {
    btn.addEventListener('click', () => {
      editModal.style.display = 'none';
      importModal.style.display = 'none';
    });
  });
  
  // Cancel buttons
  document.getElementById('cancelEdit').addEventListener('click', () => {
    editModal.style.display = 'none';
  });
  
  document.getElementById('cancelImport').addEventListener('click', () => {
    importModal.style.display = 'none';
    document.getElementById('importFile').value = '';
  });
  
  // Confirm import button
  document.getElementById('confirmImport').addEventListener('click', importHistory);
  
  // Pagination controls
  pageSizeSelect.addEventListener('change', (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1; // Reset to first page
    renderCurrentPage();
    updatePaginationInfo();
    updatePaginationNav();
  });
  
  prevPageBtn.addEventListener('click', () => {
    if (currentPage > 1) {
      goToPage(currentPage - 1);
    }
  });
  
  nextPageBtn.addEventListener('click', () => {
    const totalPages = Math.ceil(totalEntries / pageSize);
    if (currentPage < totalPages) {
      goToPage(currentPage + 1);
    }
  });
  
  // Close modals when clicking outside
  window.addEventListener('click', (e) => {
    if (e.target === editModal) {
      editModal.style.display = 'none';
    }
    if (e.target === importModal) {
      importModal.style.display = 'none';
    }
  });
}); 

// Listen for changes from options page
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'themeChanged') {
    chrome.storage.local.get(['theme', 'themeHueShift', 'themeDepth'], (data) => {
      const theme = data.theme || 'amber';
      const hueShift = data.themeHueShift || 0;
      const depth = data.themeDepth || 100;
      applyTheme(theme, hueShift, depth);
    });
  } else if (message.action === 'themeCustomizationChanged') {
    chrome.storage.local.get(['theme'], (data) => {
      const theme = data.theme || 'amber';
      applyTheme(theme, message.hueShift, message.depth);
    });
  } else if (message.action === 'fontChanged') {
    // Apply font changes immediately
    if (message.mainFont) {
      document.documentElement.style.setProperty('--main-font-family', message.mainFont);
    }
    if (message.numberFont) {
      document.documentElement.style.setProperty('--number-font-family', message.numberFont);
    }
    console.log('History page fonts updated:', message);
  }
});

// Remove global function exposure since we're using event delegation now 