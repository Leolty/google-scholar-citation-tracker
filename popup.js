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
// DOM elements
const citationCountEl = document.getElementById('citationCount');
const lastUpdatedEl = document.getElementById('lastUpdated');
const changeLabelEl = document.getElementById('changeLabel');
const changeMainEl = document.getElementById('changeMain');
const changeDailyEl = document.getElementById('changeDaily');
const trendIconEl = document.getElementById('trendIcon');
const changeSummaryEl = document.querySelector('.change-summary');
const refreshBtn = document.getElementById('refreshBtn');
const refreshIcon = refreshBtn.querySelector('.button-emoji');
const refreshText = document.getElementById('refreshText');
const viewProfileBtn = document.getElementById('viewProfileBtn');
const settingsBtn = document.getElementById('settingsBtn');
const errorMsgEl = document.getElementById('errorMsg');
const noDataEl = document.getElementById('noData');
const chartContainer = document.querySelector('.chart-container');

// Time range buttons
const rangeButtons = {
  '10d': document.getElementById('range10d'),
  '30d': document.getElementById('range30d'),
  '180d': document.getElementById('range180d'),
  'all': document.getElementById('rangeAll')
};

// Current range selection
let selectedTimeRange = '10d';

// Citation history data
let fullCitationHistory = [];

// Chart instance
let citationChart = null;

// Removed font cycling functionality - now using only options page settings

// Load saved font preferences
function loadFontPreference() {
  chrome.storage.local.get(['mainFont', 'numberFont'], (data) => {
    // Apply main font if set
    if (data.mainFont) {
      document.documentElement.style.setProperty('--main-font-family', data.mainFont);
    }
    
    // Apply number font if set, otherwise use default
    const numberFont = data.numberFont || "'Nunito', sans-serif";
    document.documentElement.style.setProperty('--number-font-family', numberFont);
    console.log('Applied fonts - Main:', data.mainFont, 'Number:', numberFont);
  });
}

// Helper functions removed - using simplified font system

// Format number with commas for thousands
function formatNumber(num) {
  if (!num || num === 'N/A' || num === '-') return num;
  
  // Remove existing commas and parse
  const cleanNum = typeof num === 'string' ? num.replace(/,/g, '') : num;
  const parsed = parseInt(cleanNum, 10);
  
  // Return formatted number with commas
  return isNaN(parsed) ? num : parsed.toLocaleString();
}

// Format date as relative time (e.g., "2 hours ago")
function formatRelativeTime(timestamp) {
  if (!timestamp) return 'Never';
  
  const now = Date.now();
  const diffMs = now - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  
  if (diffSec < 60) {
    return 'Just now';
  } else if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
  } else if (diffSec < 86400) {
    const hours = Math.floor(diffSec / 3600);
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  } else {
    const days = Math.floor(diffSec / 86400);
    return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  }
}

// Format date for chart labels based on time range and data density
function formatChartDate(timestamp, range, dataPoints) {
  const date = new Date(timestamp);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const year = date.getFullYear();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  // Calculate average days between data points
  const avgDaysBetween = range === 'all' ? 0 : range / Math.max(1, dataPoints - 1);
  
  // Format differently based on selected range and data density
  if (range === 'all' || range >= 365) {
    // For all time or ranges over a year
    if (day === 1 || day === 15) {
      return `${monthNames[month-1]} ${year}`;
    } else {
      return `${monthNames[month-1]}`;
    }
  } else if (range >= 90) {
    // For 3+ month ranges
    if (avgDaysBetween > 14) {
      // Sparse data: show month and day
      return `${monthNames[month-1]} ${day}`;
    } else {
      // Dense data: show month only
      return `${monthNames[month-1]}`;
    }
  } else if (range >= 30) {
    // For 30+ day ranges
    if (avgDaysBetween > 7) {
      // Sparse data: show month/day
      return `${month}/${day}`;
    } else {
      // Dense data: show day only
      return `${day}`;
    }
  } else {
    // For shorter ranges (7 days)
    return `${month}/${day}`;
  }
}

// Calculate citation change rate with intelligent time-based analysis
function calculateChangeRate(history, timeRange) {
  if (!history || history.length === 0) return null;
  
  // If there's only one data point, show no change
  if (history.length === 1) {
    return {
      difference: 0,
      percentage: 0,
      formattedText: '0 (0%)',
      isPositive: false,
      isNegative: false,
      trend: 'stable',
      dailyAverage: 0
    };
  }
  
  // Get newest and oldest data points
  const newest = history[history.length - 1];
  const oldest = history[0];
  
  // Convert counts to numbers (remove commas)
  const newestCount = parseInt(newest.count.replace(/,/g, ''), 10);
  const oldestCount = parseInt(oldest.count.replace(/,/g, ''), 10);
  
  if (isNaN(newestCount) || isNaN(oldestCount)) return null;
  
  // Calculate time span in days
  const timeSpanMs = newest.timestamp - oldest.timestamp;
  const timeSpanDays = Math.max(1, timeSpanMs / (24 * 60 * 60 * 1000));
  
  // Calculate absolute and percentage change
  const difference = newestCount - oldestCount;
  const percentChange = oldestCount > 0 ? (difference / oldestCount) * 100 : 0;
  const dailyAverage = difference / timeSpanDays;
  
  // Determine trend based on recent data and overall pattern
  let trend = 'stable';
  if (history.length >= 3) {
    const recent = history.slice(-3);
    const recentGrowth = recent.map((entry, i) => {
      if (i === 0) return 0;
      const prevCount = parseInt(recent[i-1].count.replace(/,/g, ''), 10);
      const currCount = parseInt(entry.count.replace(/,/g, ''), 10);
      return currCount - prevCount;
    }).filter(g => g !== 0);
    
    if (recentGrowth.length > 0) {
      const avgRecentGrowth = recentGrowth.reduce((a, b) => a + b, 0) / recentGrowth.length;
      if (avgRecentGrowth > 0.5) trend = 'rising';
      else if (avgRecentGrowth < -0.5) trend = 'falling';
    }
  }
  
  // Format the result with time-aware context
  const sign = difference > 0 ? '+' : '';
  const formattedPercentage = Math.abs(percentChange) < 0.1 ? '0.0' : percentChange.toFixed(1);
  
  // Add time context to the display
  let timeContext = '';
  if (timeRange === '10d') timeContext = 'past 10 days';
  else if (timeRange === '30d') timeContext = 'past month';
  else if (timeRange === '180d') timeContext = 'past 6 months';
  else timeContext = 'all time';
  
  return {
    difference,
    percentage: percentChange,
    formattedText: `${sign}${difference} (${sign}${formattedPercentage}%)`,
    isPositive: difference > 0,
    isNegative: difference < 0,
    trend,
    dailyAverage,
    timeContext,
    timeSpanDays: Math.round(timeSpanDays)
  };
}

// Create or update the citation history chart with intelligent display
function updateChart(history) {
  // If no history data, show the "No Data" message
  if (!history || history.length === 0) {
    chartContainer.style.display = 'none';
    noDataEl.style.display = 'block';
    return;
  }
  
  // History is already pre-processed by applySampling, so use it directly
  
  chartContainer.style.display = 'block';
  noDataEl.style.display = 'none';
  
  // Get the days value from the selected time range
  let rangeDays = selectedTimeRange === 'all' ? 'all' : parseInt(selectedTimeRange);
  
  // Prepare data for the chart with proper time-based x-axis
  const dataPoints = history.map(item => ({
    x: item.timestamp, // Use actual timestamp for x-axis
    y: parseInt(item.count.replace(/,/g, ''), 10)
  }));
  
  // Create gradient for the area under the line
  const ctx = document.getElementById('citationChart').getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 200);
  const primaryColor = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim();
  gradient.addColorStop(0, `${primaryColor}66`); // 40% opacity
  gradient.addColorStop(0.5, `${primaryColor}1A`); // 10% opacity
  gradient.addColorStop(1, `${primaryColor}00`); // 0% opacity
  
  // Smart x-axis range calculation based on time range and data distribution
  let minTs = history[0].timestamp;
  let maxTs = history[history.length - 1].timestamp;
  
  // Handle single point case
  if (history.length === 1) {
    const ts = history[0].timestamp;
    const padDays = selectedTimeRange === '10d' ? 1 : selectedTimeRange === '30d' ? 3 : 7;
    const padMs = padDays * 24 * 60 * 60 * 1000;
    minTs = ts - padMs;
    maxTs = ts + padMs;
  }
  
  const rangeMs = Math.max(1, maxTs - minTs);
  
  // Adaptive padding based on time range
  let leftPadRatio, rightPadRatio;
  if (selectedTimeRange === '10d') {
    leftPadRatio = 0.08; rightPadRatio = 0.12;
  } else if (selectedTimeRange === '30d') {
    leftPadRatio = 0.06; rightPadRatio = 0.10;
  } else if (selectedTimeRange === '180d') {
    leftPadRatio = 0.04; rightPadRatio = 0.08;
  } else {
    leftPadRatio = 0.03; rightPadRatio = 0.06;
  }
  
  const leftPadMs = Math.max(24 * 60 * 60 * 1000, Math.floor(rangeMs * leftPadRatio));
  const rightPadMs = Math.max(12 * 60 * 60 * 1000, Math.floor(rangeMs * rightPadRatio));

  // Intelligent time unit selection based on range and data density
  let timeUnit = 'day';
  const totalDaysRange = Math.max(1, Math.round(rangeMs / (1000 * 60 * 60 * 24)));
  
  // Time unit selection optimized for each range
  if (selectedTimeRange === '10d') {
    timeUnit = totalDaysRange <= 3 ? 'day' : 'day';
  } else if (selectedTimeRange === '30d') {
    timeUnit = 'week';
  } else if (selectedTimeRange === '180d') {
    timeUnit = totalDaysRange > 120 ? 'month' : 'week';
  } else { // 'all'
    if (totalDaysRange > 365 * 2) timeUnit = 'year';
    else if (totalDaysRange > 180) timeUnit = 'month';
    else if (totalDaysRange > 60) timeUnit = 'week';
    else timeUnit = 'day';
  }
  
  // Chart width consideration for label density
  const chartWidthPx = chartContainer.clientWidth || 360;
  const targetLabels = Math.max(2, Math.min(5, Math.floor(chartWidthPx / 70)));
  
  // Adjust time unit if labels would be too dense
  if (targetLabels <= 3) {
    if (timeUnit === 'day' && totalDaysRange > 7) timeUnit = 'week';
    if (timeUnit === 'week' && totalDaysRange > 60) timeUnit = 'month';
  }

  // Create or update chart
  if (citationChart) {
    citationChart.destroy();
  }
  citationChart = new Chart(ctx, {
      type: 'line',
      data: {
        datasets: [{
          label: 'Citations',
          data: dataPoints,
          borderColor: primaryColor,
          backgroundColor: gradient,
          borderWidth: 3,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: primaryColor,
          pointBorderWidth: 2,
          // Smart point radius based on time range and data density
          pointRadius: function(context) {
            const index = context.dataIndex;
            const dataLen = context.chart.data.datasets[context.datasetIndex].data.length;
            
            // Always show first and last points
            if (index === 0 || index === dataLen - 1) return 4;
            
            // Calculate optimal point visibility based on time range
            let targetPoints;
            if (selectedTimeRange === '10d') targetPoints = Math.min(8, dataLen);
            else if (selectedTimeRange === '30d') targetPoints = Math.min(10, dataLen);
            else if (selectedTimeRange === '180d') targetPoints = Math.min(12, dataLen);
            else targetPoints = Math.min(15, dataLen);
            
            // Show evenly distributed points
            const step = Math.max(1, Math.floor(dataLen / targetPoints));
            const shouldShow = (index % step === 0) || (index === dataLen - 1);
            
            return shouldShow ? 4 : 0;
          },
          pointHoverRadius: 7,
          hitRadius: 8,
          tension: 0.4,
          fill: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            displayColors: false,
            mode: 'index',
            intersect: false,
            backgroundColor: 'rgba(0, 0, 0, 0.8)',
            position: 'nearest',
            padding: 8,
            titleFont: {
              family: getComputedStyle(document.documentElement).getPropertyValue('--main-font-family').trim(),
              size: 12,
              weight: '500'
            },
            bodyFont: {
              family: getComputedStyle(document.documentElement).getPropertyValue('--main-font-family').trim(),
              size: 11
            },
            cornerRadius: 8,
            callbacks: {
              title: function(tooltipItems) {
                return 'Citations: ' + tooltipItems[0].formattedValue;
              },
              label: function(context) {
                if (history[context.dataIndex]) {
                    const date = new Date(history[context.dataIndex].timestamp);
                    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
                }
                return '';
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: false,
            grid: {
              color: 'rgba(0, 0, 0, 0.05)',
              drawBorder: false
            },
            ticks: {
              precision: 0,
              maxTicksLimit: 5,
              padding: 4,
              font: {
                family: getComputedStyle(document.documentElement).getPropertyValue('--main-font-family').trim(),
                size: 11
              },
              color: '#5f6368'
            }
          },
          x: {
            type: 'time',
            time: {
              unit: timeUnit,
              displayFormats: {
                day: 'MMM d',
                week: 'MMM d',
                month: 'MMM yyyy',
                year: 'yyyy'
              },
              tooltipFormat: 'MMM d, yyyy'
            },
            offset: false,
            afterBuildTicks: (scale) => {
              // Adaptive tick generation based on time range and data
              if (history.length === 1) {
                // Single point: show just the data point
                scale.ticks = [{ value: history[0].timestamp }];
                return scale.ticks;
              }
              
              // Determine optimal number of ticks based on time range
              let maxTicks;
              if (selectedTimeRange === '10d') {
                maxTicks = Math.min(5, Math.max(3, history.length));
              } else if (selectedTimeRange === '30d') {
                maxTicks = Math.min(6, Math.max(4, Math.ceil(history.length / 2)));
              } else if (selectedTimeRange === '180d') {
                maxTicks = Math.min(6, Math.max(4, Math.ceil(history.length / 3)));
              } else { // 'all'
                maxTicks = Math.min(6, Math.max(4, Math.ceil(history.length / 4)));
              }
              
              // Generate evenly distributed ticks
              const values = [];
              const timeSpan = maxTs - minTs;
              
              for (let i = 0; i < maxTicks; i++) {
                const ratio = i / (maxTicks - 1);
                const tickTime = minTs + (timeSpan * ratio);
                values.push(tickTime);
              }
              
              scale.ticks = values.map(v => ({ value: v }));
              return scale.ticks;
            },
            grid: {
              display: false
            },
            ticks: {
              maxRotation: 0,
              autoSkip: false,
              autoSkipPadding: 12,
              maxTicksLimit: selectedTimeRange === '10d' ? 5 : 6,
              padding: 8,
              callback: function(value) {
                const date = new Date(value);
                const spanYears = new Date(maxTs).getFullYear() !== new Date(minTs).getFullYear();
                
                // Simplified, clean label formatting
                if (selectedTimeRange === '10d') {
                  // 10 days: show month/day
                  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                } else if (selectedTimeRange === '30d') {
                  // 30 days: show month/day
                  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                } else if (selectedTimeRange === '180d') {
                  // 6 months: show month and year if needed
                  if (spanYears) {
                    return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
                  }
                  return date.toLocaleDateString(undefined, { month: 'short' });
                } else {
                  // All time: adaptive format
                  if (totalDaysRange > 365) {
                    return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
                  } else {
                    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                  }
                }
              },
              font: {
                family: getComputedStyle(document.documentElement).getPropertyValue('--main-font-family').trim(),
                size: 11
              },
              color: '#5f6368'
            },
            min: minTs - leftPadMs,
            max: maxTs + rightPadMs
          }
        },
        animation: {
          duration: 1000,
          easing: 'easeOutQuart'
        },
        elements: {
          line: {
            tension: 0.4
          }
        },
        layout: {
          // Generous padding to ensure all labels are visible
          padding: { top: 12, right: 24, bottom: 36, left: 20 }
        }
      }
    });
}

// Smart data filtering and sampling based on time range
function filterHistoryByTimeRange(history, rangeInDays) {
  if (!history || history.length === 0) return [];
  
  let filtered = history;
  
  // Apply time-based filtering
  if (rangeInDays !== 'all') {
    const now = Date.now();
    const cutoffTime = now - (rangeInDays * 24 * 60 * 60 * 1000);
    filtered = history.filter(item => item.timestamp >= cutoffTime);
  }
  
  if (filtered.length === 0) return [];
  
  // Apply intelligent sampling based on time range and data density
  return applySampling(filtered, rangeInDays);
}

// Intelligent sampling algorithm for different time ranges
function applySampling(data, timeRange) {
  if (data.length <= 2) return data;
  
  // Calculate time span and density
  const timeSpanMs = data[data.length - 1].timestamp - data[0].timestamp;
  const timeSpanDays = timeSpanMs / (24 * 60 * 60 * 1000);
  const avgDaysBetweenPoints = timeSpanDays / (data.length - 1);
  
  // Define optimal point counts for each range
  const targetPoints = {
    '10d': { min: 8, max: 15, ideal: 10 },
    '30d': { min: 10, max: 20, ideal: 15 },
    '180d': { min: 15, max: 30, ideal: 20 },
    'all': { min: 20, max: 40, ideal: 25 }
  };
  
  const target = targetPoints[timeRange] || targetPoints['all'];
  
  // If we already have an ideal number of points, return as-is
  if (data.length >= target.min && data.length <= target.max) {
    return data;
  }
  
  // If we have too few points, return all
  if (data.length < target.min) {
    return data;
  }
  
  // If we have too many points, apply smart sampling
  const sampled = [];
  
  // Always include first point
  sampled.push(data[0]);
  
  // Calculate sampling interval
  const samplingRatio = (data.length - 2) / (target.ideal - 2);
  
  // Add intermediate points using adaptive sampling
  for (let i = 1; i < data.length - 1; i++) {
    if (i === 1 || i % Math.ceil(samplingRatio) === 0 || i === data.length - 2) {
      sampled.push(data[i]);
    }
  }
  
  // Always include last point
  sampled.push(data[data.length - 1]);
  
  return sampled;
}

// Update chart with filtered data based on selected range
function updateChartWithTimeRange() {
  if (!fullCitationHistory || fullCitationHistory.length === 0) {
    noDataEl.style.display = 'block';
    chartContainer.style.display = 'none';
    return;
  }
  
  // Get the days value from the selected time range
  let days = selectedTimeRange === 'all' ? 'all' : parseInt(selectedTimeRange);
  
  // Filter history based on selected range
  const filteredHistory = filterHistoryByTimeRange(fullCitationHistory, days);
  
  if (filteredHistory.length === 0) {
    noDataEl.style.display = 'block';
    chartContainer.style.display = 'none';
    return;
  }
  
  // Update the chart with filtered data
  updateChart(filteredHistory);
  
  // Update change rate calculation and display with enhanced information
  const changeRate = calculateChangeRate(filteredHistory, selectedTimeRange);
  if (changeRate) {
    let trendIndicator = '';
    let trendEmoji = '';
    
    if (changeRate.trend === 'rising') {
      trendIndicator = '<span class="trend-indicator trend-up">📈</span>';
      trendEmoji = '📈';
    } else if (changeRate.trend === 'falling') {
      trendIndicator = '<span class="trend-indicator trend-down">📉</span>';
      trendEmoji = '📉';
    } else {
      trendIndicator = '<span class="trend-indicator trend-stable">📊</span>';
      trendEmoji = '📊';
    }
    
    // Update the compact change display - combine number and percent
    const sign = changeRate.difference > 0 ? '+' : '';
    const percentSign = changeRate.percentage > 0 ? '+' : '';
    const formattedPercent = Math.abs(changeRate.percentage) < 0.1 ? '0.0' : changeRate.percentage.toFixed(1);
    
    // Combine number and percentage in a clean format
    if (changeMainEl) {
      const formattedDifference = Math.abs(changeRate.difference).toLocaleString();
      changeMainEl.textContent = `${sign}${formattedDifference} (${percentSign}${formattedPercent}%)`;
    }
    
    // Show daily average for longer periods
    if (changeDailyEl) {
      if (changeRate.timeSpanDays > 7 && Math.abs(changeRate.dailyAverage) >= 0.1) {
        const dailyAvg = changeRate.dailyAverage.toFixed(1);
        const dailySign = changeRate.dailyAverage > 0 ? '+' : '';
        changeDailyEl.textContent = `${dailySign}${dailyAvg} citations/day`;
        changeDailyEl.style.display = 'block';
      } else {
        changeDailyEl.style.display = 'none';
      }
    }
    
    // Update trend icon
    if (trendIconEl) {
      if (changeRate.trend === 'rising') {
        trendIconEl.textContent = '📈';
      } else if (changeRate.trend === 'falling') {
        trendIconEl.textContent = '📉';
      } else {
        trendIconEl.textContent = '📊';
      }
    }
    
    // Apply trend styling to the container
    if (changeSummaryEl) {
      changeSummaryEl.classList.remove('trend-positive', 'trend-negative');
      if (changeRate.isPositive) {
        changeSummaryEl.classList.add('trend-positive');
      } else if (changeRate.isNegative) {
        changeSummaryEl.classList.add('trend-negative');
      }
    }
    
    // Update the change label to reflect current time range
    if (changeLabelEl) {
      const labels = {
        '10d': 'Change (10 days)',
        '30d': 'Change (30 days)', 
        '180d': 'Change (6 months)',
        'all': 'Change (All time)'
      };
      changeLabelEl.textContent = labels[selectedTimeRange] || 'Change (Current View)';
    }
  } else {
    // Reset display when no change data
    if (changeMainEl) changeMainEl.textContent = 'N/A';
    if (changeDailyEl) changeDailyEl.style.display = 'none';
    if (trendIconEl) trendIconEl.textContent = '📊';
    if (changeSummaryEl) {
      changeSummaryEl.classList.remove('trend-positive', 'trend-negative');
    }
    if (changeLabelEl) {
      changeLabelEl.textContent = 'Change (Current View)';
    }
  }
}

// Get current status from background script and update UI
function updateStatus() {
  chrome.runtime.sendMessage({ action: 'getStatus' }, (data) => {
    if (chrome.runtime.lastError) {
      showError('Failed to communicate with the extension.');
      return;
    }
    
    // Update citation count with formatting
    if (data.citations) {
      citationCountEl.textContent = formatNumber(data.citations);
    } else {
      citationCountEl.textContent = 'N/A';
    }
    
    // Update last updated time
    if (data.lastUpdated) {
      lastUpdatedEl.textContent = formatRelativeTime(data.lastUpdated);
    } else {
      lastUpdatedEl.textContent = 'Never';
    }
    
    // Show error message if there is one
    if (data.lastError && data.lastErrorTime && 
        Date.now() - data.lastErrorTime < 3600000) { // Show errors from the last hour
      showError(`Last error: ${data.lastError}`);
    } else {
      hideError();
    }
    
    // Update chart if there's history data
    if (data.citationHistory && data.citationHistory.length > 0) {
      // Sort history by timestamp to ensure chronological order
      fullCitationHistory = [...data.citationHistory].sort((a, b) => a.timestamp - b.timestamp);
      
      // Update button hints with data availability
      Object.values(rangeButtons).forEach(btn => {
        if (btn) updateButtonDataHint(btn);
      });
      
      // Update the chart with filtered data based on selected time range
      updateChartWithTimeRange();
    } else {
      // No history data
      fullCitationHistory = [];
      noDataEl.style.display = 'block';
      chartContainer.style.display = 'none';
      
      // Reset change display elements
      if (changeMainEl) changeMainEl.textContent = 'N/A';
      if (changeDailyEl) changeDailyEl.style.display = 'none';
      
      // Update button hints to show no data
      Object.values(rangeButtons).forEach(btn => {
        if (btn) updateButtonDataHint(btn);
      });
    }
  });
}

// Show error message
function showError(message) {
  errorMsgEl.textContent = message;
  errorMsgEl.style.display = 'block';
}

// Hide error message
function hideError() {
  errorMsgEl.style.display = 'none';
}

// Refresh data
function refreshData() {
  console.log('Refresh button clicked');
  
  // Update UI to show loading state
  refreshIcon.textContent = '⏳';
  refreshText.textContent = 'Updating...';
  refreshBtn.disabled = true;
  refreshBtn.style.opacity = '0.8';
  
  // Hide any previous error
  hideError();
  
  // Request citation update from background script
  chrome.runtime.sendMessage({ action: 'updateCitations' }, (response) => {
    console.log('Received response from background script:', response);
    
    // Reset UI after update completes
    refreshIcon.textContent = '🔄';
    refreshText.textContent = 'Refresh Now';
    refreshBtn.disabled = false;
    refreshBtn.style.opacity = '1';
    
    if (chrome.runtime.lastError) {
      console.error('Runtime error:', chrome.runtime.lastError);
      showError('Failed to communicate with extension: ' + chrome.runtime.lastError.message);
    } else if (!response || !response.success) {
      // Normalize error for better readability
      let errorText = 'Unknown error';
      if (response && response.error) {
        if (typeof response.error === 'string') {
          errorText = response.error;
        } else if (response.error && typeof response.error.message === 'string') {
          errorText = response.error.message;
        } else {
          try { errorText = JSON.stringify(response.error); } catch { errorText = String(response.error); }
        }
      }
      console.error('Update failed:', response);
      showError('Failed to update: ' + errorText);
    } else {
      console.log('Update successful:', response);
      hideError();
      updateStatus();
    }
  });
}

// Get Google Scholar URL for the view profile button
async function getScholarUrl() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['scholarId'], (data) => {
      const scholarId = data.scholarId;
      if (!scholarId) {
        // If no Scholar ID is set, open the settings page
        resolve('chrome-extension://' + chrome.runtime.id + '/options.html');
      } else {
        resolve(`https://scholar.google.com/citations?user=${scholarId}`);
      }
    });
  });
}

// Handle time range button clicks with smart feedback
function handleTimeRangeChange(event) {
  const target = event.target;
  if (!target.classList.contains('time-range-btn')) return;
  
  // Get the data-days attribute
  const newRange = target.getAttribute('data-days');
  if (!newRange) return;
  
  // Update the selected range
  selectedTimeRange = newRange;
  
  // Store the preference
  chrome.storage.local.set({ preferredTimeRange: newRange });
  
  // Update button states with enhanced feedback
  Object.values(rangeButtons).forEach(btn => {
    if (btn) {
      btn.classList.remove('active');
      // Add data count hints
      updateButtonDataHint(btn);
    }
  });
  target.classList.add('active');
  
  // Update the chart with the new time range
  updateChartWithTimeRange();
}

// Update button hints with data availability (simplified)
function updateButtonDataHint(button) {
  if (!fullCitationHistory || fullCitationHistory.length === 0) {
    button.style.opacity = '0.5';
    button.title = 'No data available';
    return;
  }
  
  const range = button.getAttribute('data-days');
  const filteredData = filterHistoryByTimeRange(fullCitationHistory, range === 'all' ? 'all' : parseInt(range));
  const dataCount = filteredData.length;
  
  // Only adjust opacity, don't change button text
  if (dataCount === 0) {
    button.style.opacity = '0.5';
    button.title = 'No data in this time range';
  } else {
    button.style.opacity = '1';
    button.title = `Show ${range === 'all' ? 'all time' : range} data (${dataCount} data points)`;
  }
  
  // Keep original clean text
  const originalTexts = {
    '10d': '10d',
    '30d': '30d', 
    '180d': '180d',
    'all': 'All'
  };
  button.textContent = originalTexts[range] || button.textContent.split(' (')[0];
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
  // Apply theme from storage to popup root CSS variables
  try {
    chrome.storage.local.get(['theme', 'themeHueShift', 'themeDepth'], (data) => {
      const theme = data.theme || 'amber';
      const hueShift = data.themeHueShift || 0;
      const depth = data.themeDepth || 100;
      applyTheme(theme, hueShift, depth);
    });
  } catch {}
  // Set default active button
  if (rangeButtons['10d']) {
      rangeButtons['10d'].classList.add('active');
  }

  // Load saved time range preference if available
  chrome.storage.local.get(['preferredTimeRange'], (data) => {
    if (data.preferredTimeRange) {
      selectedTimeRange = data.preferredTimeRange;
      
      // Update button states
      Object.values(rangeButtons).forEach(btn => {
        if (btn) {
            btn.classList.remove('active');
            if (btn.getAttribute('data-days') === selectedTimeRange) {
              btn.classList.add('active');
            }
        }
      });
    }
  });
  
  // Load font preference
  loadFontPreference();
  
  // Update status when popup opens
  updateStatus();
  
  // Check if we need to refresh (if last update was more than 30 minutes ago)
  chrome.storage.local.get(['lastUpdated'], (data) => {
    if (!data.lastUpdated || Date.now() - data.lastUpdated > 30 * 60 * 1000) {
      // Auto-refresh if data is stale or missing
      refreshData();
    }
  });
  
  // Add event listeners for time range buttons
  const timeRangeSelector = document.querySelector('.time-range-selector');
  if (timeRangeSelector) {
    timeRangeSelector.addEventListener('click', handleTimeRangeChange);
  }
  
  // Refresh button
  if (refreshBtn) {
    refreshBtn.addEventListener('click', refreshData);
  }
  
  // View profile button
  if (viewProfileBtn) {
    viewProfileBtn.addEventListener('click', async () => {
        const scholarUrl = await getScholarUrl();
        chrome.tabs.create({ url: scholarUrl });
    });
    
    // Update button text based on whether Scholar ID is set
    chrome.storage.local.get(['scholarId'], (data) => {
      if (!data.scholarId) {
        viewProfileBtn.innerHTML = `
          <span class="button-emoji" aria-hidden="true">⚙️</span>
          <span>Set Scholar ID</span>
        `;
      }
    });
  }
  
  // Settings button
  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
        chrome.runtime.openOptionsPage();
    });
  }
});

// Listen for updates from the background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'updateUIAfterFetch') {
    updateStatus();
  } else if (message.action === 'themeChanged') {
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
      console.log('Received font update from options:', message.numberFont);
    }
    console.log('Popup fonts updated:', message);
  }
});