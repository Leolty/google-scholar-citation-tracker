// Default configuration
const DEFAULT_CONFIG = {
  scholarId: '',             // No default Scholar ID - user must specify
  updateInterval: 30,        // Default update interval in minutes
  retryAttempts: 3,          // Number of retry attempts
  retryDelay: 60000,         // Delay between retries in ms (1 minute)
  historyLength: 100000000,  // Number of historical data points to keep (default: 1e8)
  recordMode: 'daily'        // Default to daily recording mode
};

// Function to get the current configuration
async function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['scholarId', 'updateInterval', 'recordMode', 'historyLength', 'theme', 'themeIntensity', 'themeContrast'], (data) => {
      resolve({
        scholarId: data.scholarId || DEFAULT_CONFIG.scholarId,
        updateInterval: data.updateInterval || DEFAULT_CONFIG.updateInterval,
        recordMode: data.recordMode || DEFAULT_CONFIG.recordMode,
        retryAttempts: DEFAULT_CONFIG.retryAttempts,
        retryDelay: DEFAULT_CONFIG.retryDelay,
        historyLength: (typeof data.historyLength === 'number' && data.historyLength > 0)
          ? data.historyLength
          : DEFAULT_CONFIG.historyLength,
        theme: data.theme || 'amber',
        themeIntensity: data.themeIntensity || 100,
        themeContrast: data.themeContrast || 100
      });
    });
  });
}

// Generate the Google Scholar URL based on the user ID
function getScholarUrl(scholarId) {
  return `https://scholar.google.com/citations?user=${scholarId}`;
}

// Function to fetch and parse the citation count
async function fetchCitationCount(scholarId) {
  const scholarUrl = getScholarUrl(scholarId);
  console.log('Fetching citations from:', scholarUrl);
  
  try {
    const response = await fetch(scholarUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      },
      cache: 'no-store'
    });
    
    console.log('Response status:', response.status);
    
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }
    
    const text = await response.text();
    console.log('Response text length:', text.length);
    
    // Try multiple regex patterns to find the citation count
    const patterns = [
      /<td[^>]*class="gsc_rsb_std">([\d,]+)<\/td>/i,
      /<td[^>]*class="gsc_rsb_std"[^>]*>([\d,]+)<\/td>/i,
      /"gsc_rsb_std"[^>]*>([\d,]+)</i,
      /Citations[^>]*>([\d,]+)</i
    ];
    
    let match = null;
    for (const pattern of patterns) {
      match = text.match(pattern);
      if (match && match[1]) {
        console.log('Found citation count with pattern:', pattern);
        break;
      }
    }
    
    if (match && match[1]) {
      const count = match[1].trim();
      console.log('Extracted citation count:', count);
      return count;
    } else {
      console.error('Citation count not found. Page content preview:', text.substring(0, 500));
      throw new Error('Citation count not found on page');
    }
  } catch (error) {
    console.error('Error fetching citation count:', error);
    throw error;
  }
}

// Update badge with count and color based on changes
// Function to aggregate history to one entry per day (earliest entry for that day)
function aggregateHistoryByDay(history) {
  if (!history || history.length === 0) return [];

  const aggregated = {}; // Use an object to store the earliest entry for each day

  history.forEach(entry => {
    const date = new Date(entry.timestamp);
    // Format date as YYYY-MM-DD for consistent key
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    // If an entry for this date already exists, keep the earliest one
    if (!aggregated[dateKey] || entry.timestamp < aggregated[dateKey].timestamp) {
      aggregated[dateKey] = entry;
    }
  });

  // Convert the aggregated object back to an array and sort by timestamp
  const sortedAggregated = Object.values(aggregated).sort((a, b) => a.timestamp - b.timestamp);
  return sortedAggregated;
}

function updateBadge(count, previousCount) {
  // Set badge text
  chrome.action.setBadgeText({ text: count });
  
  // Improve badge appearance
  chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  
  // Set badge color based on citation changes
  if (previousCount && count !== 'N/A' && count !== 'ERR') {
    // Parse the counts (remove commas and convert to numbers)
    const currentNum = parseInt(count.replace(/,/g, ''), 10);
    const previousNum = parseInt(previousCount.replace(/,/g, ''), 10);
    
    if (!isNaN(currentNum) && !isNaN(previousNum)) {
      if (currentNum > previousNum) {
        // Green for increase
        chrome.action.setBadgeBackgroundColor({ color: '#34A853' }); // Google green
        
        // Flash animation effect for increases
        setTimeout(() => {
          chrome.action.setBadgeBackgroundColor({ color: '#1E8E3E' }); // Darker green
          setTimeout(() => {
            chrome.action.setBadgeBackgroundColor({ color: '#34A853' }); // Back to normal green
          }, 300);
        }, 300);
      } else if (currentNum < previousNum) {
        // Red for decrease (unlikely but possible)
        chrome.action.setBadgeBackgroundColor({ color: '#EA4335' }); // Google red
      } else {
        // Blue for no change
        chrome.action.setBadgeBackgroundColor({ color: '#4285F4' }); // Google blue
      }
    } else {
      // Default blue
      chrome.action.setBadgeBackgroundColor({ color: '#4285F4' });
    }
  } else if (count === 'ERR') {
    // Error state
    chrome.action.setBadgeBackgroundColor({ color: '#EA4335' }); // Google red
  } else if (count === 'N/A') {
    // Not available state
    chrome.action.setBadgeBackgroundColor({ color: '#FBBC05' }); // Google yellow
  } else {
    // Default blue
    chrome.action.setBadgeBackgroundColor({ color: '#4285F4' });
  }
}


// Main function to update citations with retry mechanism
async function updateCitations(manualUpdate = false) {
  const config = await getConfig();
  
  // Check if Scholar ID is configured
  if (!config.scholarId) {
    console.log('No Scholar ID configured, skipping update');
    chrome.action.setBadgeText({ text: 'N/A' });
    chrome.action.setBadgeBackgroundColor({ color: '#FBBC05' });
    return { success: false, error: 'No Scholar ID configured. Please set one in the options.' };
  }
  
  let attemptsLeft = manualUpdate ? 1 : config.retryAttempts;
  let lastError = null;
  
  // Get previous citation count for comparison
  const data = await new Promise(resolve => {
    chrome.storage.local.get(['citations'], (data) => resolve(data));
  });
  const previousCount = data.citations;
  
  // Try to fetch citation count with retries
  while (attemptsLeft > 0) {
    try {
      const count = await fetchCitationCount(config.scholarId);
      
      // Update badge, storage and history
      updateBadge(count, previousCount);
      const updateTime = Date.now();
      chrome.storage.local.set({ citations: count, lastUpdated: updateTime });
      
      // Get the config first to check recording mode
      getConfig().then(config => {
        // Make sure to create an initial history entry with date checking
        chrome.storage.local.get(['citationHistory'], (data) => {
          let history = data.citationHistory || [];
          const updateTime = Date.now();
          
          // Add the new entry
          history.push({
            count: count,
            timestamp: updateTime
          });

          // Aggregate history to ensure only one entry per day
          history = aggregateHistoryByDay(history);
        
          // Limit history length
          const historyLength = config.historyLength; // Maximum entries to keep
          if (history.length > historyLength) {
            history = history.slice(-historyLength);
          }
          
          // Save updated history
          chrome.storage.local.set({ citationHistory: history });
        });
      });
      
      console.log('Citation count updated:', count);
      return { success: true, citations: count };
    } catch (error) {
      lastError = error;
      attemptsLeft--;
      
      if (attemptsLeft > 0) {
        console.warn(`Update failed, retrying in ${config.retryDelay/1000}s...`, error);
        await new Promise(resolve => setTimeout(resolve, config.retryDelay));
      }
    }
  }
  
  // All attempts failed
  console.error('Failed to update citation count after multiple attempts:', lastError);
  chrome.action.setBadgeText({ text: 'ERR' });
  chrome.action.setBadgeBackgroundColor({ color: '#dc3545' });
  chrome.storage.local.set({ 
    lastError: lastError?.message || 'Unknown error',
    lastErrorTime: Date.now()
  });
  
  return { success: false, error: lastError?.message || 'Unknown error' };
}

// Handle messages from options page and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Received message:', message);
  
  if (message.action === "updateCitations") {
    console.log('Starting manual citation update...');
    updateCitations(true).then(response => {
      console.log('Update completed with response:', response);
      sendResponse(response);
      // After updating, send a message to the popup to update its UI
      if (response.success) {
        // Notify popup if it's open; ignore error if no receiver (popup closed)
        try {
          chrome.runtime.sendMessage({ action: 'updateUIAfterFetch' }, () => {
            // Swallow "Receiving end does not exist" silently
            void chrome.runtime.lastError;
          });
        } catch (_) {
          // No-op
        }
      }
    }).catch(error => {
      console.error('Update failed with error:', error);
      sendResponse({ success: false, error: error.message });
    });
    return true; // Indicate that we will respond asynchronously
  } else if (message.action === "testConnection") {
    // Test connection with specific scholar ID
    fetchCitationCount(message.scholarId)
      .then(count => sendResponse({ success: true, citations: count }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Indicate that we will respond asynchronously
  } else if (message.action === "getStatus") {
    // Get current status for popup
    chrome.storage.local.get(
      ['citations', 'lastUpdated', 'lastError', 'lastErrorTime', 'citationHistory'], 
      data => sendResponse(data)
    );
    return true; // Indicate that we will respond asynchronously
  }
});

// Initialize extension
async function initialize() {
  const config = await getConfig();
  
  // Create alarm for periodic updates
  chrome.alarms.create('periodicUpdate', { periodInMinutes: config.updateInterval });
  
  // Check if we need to initialize history
  chrome.storage.local.get(['citationHistory'], (data) => {
    if (!data.citationHistory || data.citationHistory.length === 0) {
      console.log('No citation history found, initializing...');
      // Immediately create a first history entry
      setTimeout(() => updateCitations(), 1000);
    } else {
      // Delay initial update to avoid overwhelming the service worker
      setTimeout(() => updateCitations(), 5000);
    }
  });
}

// Listen for installation/update events
chrome.runtime.onInstalled.addListener(initialize);

// Listen for browser startup
chrome.runtime.onStartup.addListener(initialize);

// Listen for alarm events
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'periodicUpdate') {
    console.log("Periodic update triggered by alarm.");
    updateCitations();
  }
});