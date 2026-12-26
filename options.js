// Save options to storage
function saveOptions() {
  const scholarId = document.getElementById('scholarId').value.trim();
  const updateInterval = parseInt(document.getElementById('updateInterval').value);
  const recordMode = document.getElementById('recordMode').value;
  const selectedThemeCard = document.querySelector('.theme-card.selected');
  const theme = selectedThemeCard ? selectedThemeCard.dataset.theme : 'sunset';
  const themeIntensity = parseInt(document.getElementById('themeIntensity')?.value || 100);
  const themeContrast = parseInt(document.getElementById('themeContrast')?.value || 100);
  const historyLength = 100000000; // Fixed large value
  const selectedMainFont = document.querySelector('.font-option[data-type="main"].selected');
  const selectedNumberFont = document.querySelector('.font-option[data-type="number"].selected');
  const mainFont = selectedMainFont ? selectedMainFont.dataset.value : "'Libre Baskerville', 'Georgia', 'Times New Roman', serif";
  const numberFont = selectedNumberFont ? selectedNumberFont.dataset.value : "'Nunito', sans-serif";
  const saveButton = document.getElementById('saveOptions');
  
  // Validation
  if (!scholarId) {
    showStatus('Please enter a Google Scholar ID', 'error');
    return;
  }
  
  if (isNaN(updateInterval) || updateInterval < 5 || updateInterval > 1440) {
    showStatus('Update interval must be between 5 and 1440 minutes', 'error');
    return;
  }
  
  if (recordMode !== 'daily' && recordMode !== 'all') {
    showStatus('Invalid recording mode selected', 'error');
    return;
  }
  
  // Show loading state
  const originalButtonText = saveButton.innerHTML;
  saveButton.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="save-spinner" style="margin-right: 8px; animation: spin 1s linear infinite;">
      <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
    </svg>
    Saving...
  `;
  saveButton.disabled = true;

  // Save to storage
  chrome.storage.local.set({
    scholarId: scholarId,
    updateInterval: updateInterval,
    recordMode: recordMode,
    theme: theme,
    themeIntensity: themeIntensity,
    themeContrast: themeContrast,
    historyLength: historyLength,
    mainFont: mainFont,
    numberFont: numberFont
  }, () => {
    // Update the alarm with new interval
    chrome.alarms.clear('periodicUpdate', () => {
      chrome.alarms.create('periodicUpdate', { periodInMinutes: updateInterval });
    });
    
    // Trigger an immediate update with the new ID
    chrome.runtime.sendMessage({ action: "updateCitations" });
  
  // Broadcast theme change to other pages (popup/history) to react immediately
  chrome.runtime.sendMessage({ action: 'themeChanged' });
    
    // Restore button state after short delay
    setTimeout(() => {
      saveButton.innerHTML = originalButtonText;
      saveButton.disabled = false;
      
      // Add checkmark animation
      showStatus('Settings saved successfully!', 'success');
      
      // Add success animation to the button
      saveButton.classList.add('success-animation');
      setTimeout(() => {
        saveButton.classList.remove('success-animation');
      }, 1500);
    }, 1000);
  });
}

// Test the connection to Google Scholar with the current ID
function testConnection() {
  const scholarId = document.getElementById('scholarId').value.trim();
  const testButton = document.getElementById('testConnection');
  
  if (!scholarId) {
    showStatus('Please enter a Google Scholar ID', 'error');
    return;
  }
  
  // Show loading state
  const originalButtonText = testButton.innerHTML;
  testButton.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="test-spinner" style="margin-right: 8px; animation: spin 1s linear infinite;">
      <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
    </svg>
    Testing...
  `;
  testButton.disabled = true;
  
  showStatus('Testing connection...', 'info');
  
  // Send a message to the background script to test the connection
  chrome.runtime.sendMessage(
    { action: "testConnection", scholarId: scholarId },
    (response) => {
      // Restore button state
      testButton.innerHTML = originalButtonText;
      testButton.disabled = false;
      
      if (response && response.success) {
        showStatus(`Connection successful! Found ${response.citations} citations.`, 'success');
      } else {
        showStatus(`Connection failed: ${response.error || 'Unknown error'}`, 'error');
      }
    }
  );
}

// Restore saved options
function restoreOptions() {
  chrome.storage.local.get(['scholarId', 'updateInterval', 'recordMode', 'theme', 'themeSettings', 'themeHueShift', 'themeDepth'], (data) => {
    if (data.scholarId) {
      document.getElementById('scholarId').value = data.scholarId;
    }
    
    if (data.updateInterval) {
      document.getElementById('updateInterval').value = data.updateInterval;
    }
    
    const recordMode = data.recordMode || 'daily';
    document.getElementById('recordMode').value = recordMode;
    
    // Update the visual mode selector
    document.querySelectorAll('.mode-option').forEach(option => {
      const isSelected = option.dataset.value === recordMode;
      option.classList.toggle('selected', isSelected);
      option.querySelector('.mode-radio').textContent = isSelected ? '●' : '○';
    });
    
    // Theme default
    // Theme cards selection state (fallback to amber)
    const selectedTheme = data.theme || 'amber';
    const cards = document.querySelectorAll('.theme-card');
    cards.forEach(el => {
      el.classList.toggle('selected', el.dataset.theme === selectedTheme);
    });
    
    // Restore theme customization sliders for current theme
    const themeSettings = data.themeSettings || {};
    const currentThemeSettings = themeSettings[selectedTheme] || {
      hueShift: data.themeHueShift || 0,
      depth: data.themeDepth || 100
    };
    
    const themeHueShift = currentThemeSettings.hueShift;
    const themeDepth = currentThemeSettings.depth;
    
    const hueSlider = document.getElementById('themeHue');
    const depthSlider = document.getElementById('themeDepth');
    
    if (hueSlider) hueSlider.value = themeHueShift;
    if (depthSlider) depthSlider.value = themeDepth;
    
    // Update display values
    const hueValue = document.getElementById('hueValue');
    const depthValue = document.getElementById('depthValue');
    
    if (hueValue) hueValue.textContent = themeHueShift + '°';
    if (depthValue) depthValue.textContent = themeDepth + '%';
    
    // Apply the current theme to options page immediately
    applyThemeToOptions(selectedTheme, themeHueShift, themeDepth);
    
    // Show warning if no Scholar ID is set
    if (!data.scholarId) {
      showStatus('⚠️ Please set your Google Scholar ID to start tracking citations', 'error');
    }
  });
}

// Simple status message display - no animations, no auto-hide
function showStatus(message, type) {
  const statusElement = document.getElementById('status');
  if (!statusElement) return;
  
  statusElement.textContent = message;
  statusElement.className = `status ${type}`;
  statusElement.style.display = 'block';
  statusElement.style.opacity = '1';
  statusElement.style.transform = 'none';
  statusElement.style.transition = 'none';
}

// Theme status function removed - no longer needed

// Set up event listeners
document.addEventListener('DOMContentLoaded', () => {
    restoreOptions();
    document.getElementById('saveOptions').addEventListener('click', saveOptions);
    document.getElementById('testConnection').addEventListener('click', testConnection);
    
    // Live apply theme via cards
    const themeSelector = document.getElementById('themeSelector');
    if (themeSelector) {
      themeSelector.addEventListener('click', (e) => {
        const card = e.target.closest('.theme-card');
        if (!card) return;
        const theme = card.dataset.theme;
        chrome.storage.local.set({ theme }, () => {
          document.querySelectorAll('.theme-card').forEach(el => {
            el.classList.toggle('selected', el === card);
          });
          chrome.runtime.sendMessage({ action: 'themeChanged' });
          
          // Load settings for the selected theme
          chrome.storage.local.get(['themeSettings'], (data) => {
            const themeSettings = data.themeSettings || {};
            const currentThemeSettings = themeSettings[theme] || {
              hueShift: 0,
              depth: 100
            };
            
            // Update sliders with theme-specific settings
            const hueSlider = document.getElementById('themeHue');
            const depthSlider = document.getElementById('themeDepth');
            
            if (hueSlider) hueSlider.value = currentThemeSettings.hueShift;
            if (depthSlider) depthSlider.value = currentThemeSettings.depth;
            
            // Update display values
            const hueValue = document.getElementById('hueValue');
            const depthValue = document.getElementById('depthValue');
            
            if (hueValue) hueValue.textContent = currentThemeSettings.hueShift + '°';
            if (depthValue) depthValue.textContent = currentThemeSettings.depth + '%';
            
            applyThemeToOptions(theme, currentThemeSettings.hueShift, currentThemeSettings.depth);
          });
        });
      });
    }
    
    // Theme customization slider event handlers
    const hueSlider = document.getElementById('themeHue');
    const depthSlider = document.getElementById('themeDepth');
    
    if (hueSlider && depthSlider) {
      const updateThemeCustomization = () => {
        const selectedThemeCard = document.querySelector('.theme-card.selected');
        const theme = selectedThemeCard ? selectedThemeCard.dataset.theme : 'amber';
        const hueShift = parseInt(hueSlider.value);
        const depth = parseInt(depthSlider.value);
        
        // Update display values
        const hueValue = document.getElementById('hueValue');
        const depthValue = document.getElementById('depthValue');
        
        if (hueValue) hueValue.textContent = hueShift + '°';
        if (depthValue) depthValue.textContent = depth + '%';
        
        applyThemeToOptions(theme, hueShift, depth);
        
        // Save settings per theme
        const themeSettings = {
          [theme]: {
            hueShift: hueShift,
            depth: depth
          }
        };
        
        // Get existing theme settings and merge
        chrome.storage.local.get(['themeSettings'], (existingData) => {
          const allSettings = { ...(existingData.themeSettings || {}), ...themeSettings };
          chrome.storage.local.set({
            themeSettings: allSettings,
            // Also keep global settings for backward compatibility
            themeHueShift: hueShift,
            themeDepth: depth
          }, () => {
            chrome.runtime.sendMessage({
              action: 'themeCustomizationChanged',
              hueShift: hueShift,
              depth: depth
            }).catch(() => {
              // Ignore errors if popup is not open
            });
          });
        });
      };
      
      hueSlider.addEventListener('input', updateThemeCustomization);
      depthSlider.addEventListener('input', updateThemeCustomization);
    }
    
    // Mode selector event handling - live save
    document.querySelectorAll('.mode-option').forEach(option => {
      option.addEventListener('click', () => {
        const mode = option.dataset.value;
        
        // Update UI selection state
        document.querySelectorAll('.mode-option').forEach(el => {
          el.classList.remove('selected');
        });
        
        option.classList.add('selected');
        
        // Update hidden select
        document.getElementById('recordMode').value = mode;
        
        // Save immediately
        chrome.storage.local.set({ recordMode: mode }, () => {
          // Recording mode changes are applied immediately, no status message needed
        });
      });
    });
    
    // Load font settings
    loadFontSettings();
    
    // Reset colors button
    const resetBtn = document.getElementById('resetColors');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const selectedThemeCard = document.querySelector('.theme-card.selected');
        const theme = selectedThemeCard ? selectedThemeCard.dataset.theme : 'amber';
        
        // Reset to default values
        const defaultSettings = {
          hueShift: 0,
          depth: 100
        };
        
        // Update sliders
        const hueSlider = document.getElementById('themeHue');
        const depthSlider = document.getElementById('themeDepth');
        
        if (hueSlider) hueSlider.value = defaultSettings.hueShift;
        if (depthSlider) depthSlider.value = defaultSettings.depth;
        
        // Update display values
        const hueValue = document.getElementById('hueValue');
        const depthValue = document.getElementById('depthValue');
        
        if (hueValue) hueValue.textContent = defaultSettings.hueShift + '°';
        if (depthValue) depthValue.textContent = defaultSettings.depth + '%';
        
        // Apply and save
        applyThemeToOptions(theme, defaultSettings.hueShift, defaultSettings.depth);
        
        // Save to storage
        chrome.storage.local.get(['themeSettings'], (existingData) => {
          const allSettings = { ...(existingData.themeSettings || {}), [theme]: defaultSettings };
          chrome.storage.local.set({
            themeSettings: allSettings,
            themeHueShift: defaultSettings.hueShift,
            themeDepth: defaultSettings.depth
          }, () => {
            chrome.runtime.sendMessage({
              action: 'themeCustomizationChanged',
              hueShift: defaultSettings.hueShift,
              depth: defaultSettings.depth
            }).catch(() => {});
          });
        });
        
        // Add visual feedback
        resetBtn.style.transform = 'scale(0.95)';
        setTimeout(() => {
          resetBtn.style.transform = '';
        }, 150);
      });
    }
    
    // Random colors button
    const randomBtn = document.getElementById('randomColors');
    if (randomBtn) {
      randomBtn.addEventListener('click', () => {
        const selectedThemeCard = document.querySelector('.theme-card.selected');
        const theme = selectedThemeCard ? selectedThemeCard.dataset.theme : 'amber';
        
        // Generate random values
        const randomSettings = {
          hueShift: Math.floor(Math.random() * 61) - 30, // -30 to 30
          depth: Math.floor(Math.random() * 101) + 50    // 50 to 150
        };
        
        // Update sliders
        const hueSlider = document.getElementById('themeHue');
        const depthSlider = document.getElementById('themeDepth');
        
        if (hueSlider) hueSlider.value = randomSettings.hueShift;
        if (depthSlider) depthSlider.value = randomSettings.depth;
        
        // Update display values
        const hueValue = document.getElementById('hueValue');
        const depthValue = document.getElementById('depthValue');
        
        if (hueValue) hueValue.textContent = randomSettings.hueShift + '°';
        if (depthValue) depthValue.textContent = randomSettings.depth + '%';
        
        // Apply and save
        applyThemeToOptions(theme, randomSettings.hueShift, randomSettings.depth);
        
        // Save to storage
        chrome.storage.local.get(['themeSettings'], (existingData) => {
          const allSettings = { ...(existingData.themeSettings || {}), [theme]: randomSettings };
          chrome.storage.local.set({
            themeSettings: allSettings,
            themeHueShift: randomSettings.hueShift,
            themeDepth: randomSettings.depth
          }, () => {
            chrome.runtime.sendMessage({
              action: 'themeCustomizationChanged',
              hueShift: randomSettings.hueShift,
              depth: randomSettings.depth
            }).catch(() => {});
          });
        });
        
        // Add visual feedback
        randomBtn.style.transform = 'scale(0.95)';
        setTimeout(() => {
          randomBtn.style.transform = '';
        }, 150);
      });
    }
});

function applyThemeToOptions(theme, hueShift = 0, depth = 100) {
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

// Font management functions
function updateFontPreview() {
  const selectedMainFont = document.querySelector('.font-option[data-type="main"].selected');
  const selectedNumberFont = document.querySelector('.font-option[data-type="number"].selected');
  
  if (selectedMainFont && selectedNumberFont) {
    const mainFont = selectedMainFont.dataset.value;
    const numberFont = selectedNumberFont.dataset.value;
    
    // Update preview elements
    const previewInterface = document.getElementById('previewInterface');
    const previewCitation = document.getElementById('previewCitation');
    
    if (previewInterface) previewInterface.style.fontFamily = mainFont;
    if (previewCitation) previewCitation.style.fontFamily = numberFont;
    
    // Update CSS variables
    document.documentElement.style.setProperty('--main-font-family', mainFont);
    document.documentElement.style.setProperty('--number-font-family', numberFont);
  }
}

// Font options data
const fontOptions = {
  main: [
    { name: 'Libre Baskerville', desc: 'Serif', value: "'Libre Baskerville', 'Georgia', 'Times New Roman', serif", sample: 'Aa' },
    { name: 'Inter', desc: 'Modern', value: "'Inter', 'SF Pro Display', system-ui, sans-serif", sample: 'Aa' },
    { name: 'Poppins', desc: 'Rounded', value: "'Poppins', sans-serif", sample: 'Aa' },
    { name: 'Playfair Display', desc: 'Elegant', value: "'Playfair Display', serif", sample: 'Aa' },
    { name: 'Work Sans', desc: 'Clean', value: "'Work Sans', sans-serif", sample: 'Aa' },
    { name: 'Crimson Text', desc: 'Literary', value: "'Crimson Text', serif", sample: 'Aa' },
    { name: 'DM Sans', desc: 'Minimal', value: "'DM Sans', sans-serif", sample: 'Aa' },
    { name: 'Merriweather', desc: 'Reading', value: "'Merriweather', serif", sample: 'Aa' },
    { name: 'System Font', desc: 'Native', value: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", sample: 'Aa' }
  ],
  number: [
    { name: 'Nunito', desc: 'Friendly', value: "'Nunito', sans-serif", sample: '123' },
    { name: 'Montserrat', desc: 'Strong', value: "'Montserrat', sans-serif", sample: '123' },
    { name: 'Space Grotesk', desc: 'Future', value: "'Space Grotesk', sans-serif", sample: '123' },
    { name: 'JetBrains Mono', desc: 'Code', value: "'JetBrains Mono', monospace", sample: '123' },
    { name: 'Lato', desc: 'Classic', value: "'Lato', sans-serif", sample: '123' },
    { name: 'Fira Code', desc: 'Dev', value: "'Fira Code', monospace", sample: '123' },
    { name: 'Plus Jakarta Sans', desc: 'Smooth', value: "'Plus Jakarta Sans', sans-serif", sample: '123' },
    { name: 'Source Code Pro', desc: 'Tech', value: "'Source Code Pro', monospace", sample: '123' },
    { name: 'Open Sans', desc: 'Web', value: "'Open Sans', sans-serif", sample: '123' }
  ]
};

function createFontOptions() {
  const mainSelector = document.getElementById('mainFontSelector');
  const numberSelector = document.getElementById('numberFontSelector');
  
  if (mainSelector) {
    mainSelector.innerHTML = '';
    fontOptions.main.forEach(font => {
      const option = document.createElement('div');
      option.className = 'font-option';
      option.dataset.type = 'main';
      option.dataset.value = font.value;
      option.innerHTML = `
        <div class="font-option-name">${font.name}</div>
        <div class="font-option-sample" style="font-family: ${font.value}">${font.sample}</div>
        <div class="font-option-desc">${font.desc}</div>
      `;
      option.addEventListener('click', () => selectFontOption(option, 'main'));
      mainSelector.appendChild(option);
    });
  }
  
  if (numberSelector) {
    numberSelector.innerHTML = '';
    fontOptions.number.forEach(font => {
      const option = document.createElement('div');
      option.className = 'font-option';
      option.dataset.type = 'number';
      option.dataset.value = font.value;
      option.innerHTML = `
        <div class="font-option-name">${font.name}</div>
        <div class="font-option-sample" style="font-family: ${font.value}">${font.sample}</div>
        <div class="font-option-desc">${font.desc}</div>
      `;
      option.addEventListener('click', () => selectFontOption(option, 'number'));
      numberSelector.appendChild(option);
    });
  }
}

function selectFontOption(selectedOption, type) {
  // Remove selection from other options of the same type
  document.querySelectorAll(`.font-option[data-type="${type}"]`).forEach(option => {
    option.classList.remove('selected');
  });
  
  // Select the clicked option
  selectedOption.classList.add('selected');
  
  // Update preview
  updateFontPreview();
  
  // Save immediately to storage
  saveFontSettings();
}

// Save font settings immediately when changed
function saveFontSettings() {
  const selectedMainFont = document.querySelector('.font-option[data-type="main"].selected');
  const selectedNumberFont = document.querySelector('.font-option[data-type="number"].selected');
  
  if (selectedMainFont && selectedNumberFont) {
    const mainFont = selectedMainFont.dataset.value;
    const numberFont = selectedNumberFont.dataset.value;
    
    // Save to storage
    chrome.storage.local.set({
      mainFont: mainFont,
      numberFont: numberFont
    }, () => {
      // Notify other pages (like popup) that fonts have changed
      chrome.runtime.sendMessage({
        action: 'fontChanged',
        mainFont: mainFont,
        numberFont: numberFont
      }).catch(() => {
        // Ignore errors if popup is not open
      });
      
      // Typography changes are applied immediately, no status message needed
      
      console.log('Fonts saved:', { mainFont, numberFont });
    });
  }
}

function loadFontSettings() {
  chrome.storage.local.get(['mainFont', 'numberFont'], (data) => {
    // Set defaults if no saved settings
    const defaultMainFont = "'Inter', 'SF Pro Display', system-ui, sans-serif";
    const defaultNumberFont = "'Nunito', sans-serif";
    
    const mainFont = data.mainFont || defaultMainFont;
    const numberFont = data.numberFont || defaultNumberFont;
    
    // Create font options first
    createFontOptions();
    
    // Select the saved fonts
    const mainOption = document.querySelector(`.font-option[data-type="main"][data-value="${mainFont}"]`);
    const numberOption = document.querySelector(`.font-option[data-type="number"][data-value="${numberFont}"]`);
    
    if (mainOption) mainOption.classList.add('selected');
    else document.querySelector('.font-option[data-type="main"]')?.classList.add('selected');
    
    if (numberOption) numberOption.classList.add('selected');
    else document.querySelector('.font-option[data-type="number"]')?.classList.add('selected');
    
    updateFontPreview();
  });
}

// Font settings initialization moved to main DOMContentLoaded listener