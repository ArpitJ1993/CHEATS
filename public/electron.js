// Load environment variables first
require('dotenv').config();

const { app, BrowserWindow, ipcMain, dialog, screen, Tray, Menu, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

// Import audio service
const audioService = require('./audioService');

const isDev = process.env.NODE_ENV === 'development' || process.env.npm_lifecycle_event === 'electron-dev';

let mainWindow;
let overlayWindow;
let tray;
let isManuallyHidden = false;
let isCurrentlyScreenSharing = false;
let isContentProtected = false;

// Screen sharing detection function
function setupScreenSharingDetection() {
  let isScreenSharing = false;
  let windowStateBeforeHiding = null;
  
  // Comprehensive screen sharing detection
  const screenSharingApps = [
    'zoom', 'teams', 'meet', 'skype', 'discord', 'slack', 'webex', 'gotomeeting',
    'bluejeans', 'jitsi', 'whereby', 'bigbluebutton', 'record', 'share', 'screen',
    'obs', 'quicktime', 'camtasia', 'screenflow', 'loom', 'bandicam', 'fraps',
    'chrome', 'firefox', 'edge', 'safari', 'opera', 'brave', 'vivaldi'
  ];
  
  // Check for screen sharing every 500ms for more responsive detection
  setInterval(async () => {
    if (mainWindow) {
      try {
        const { exec } = require('child_process');
        const util = require('util');
        const execAsync = util.promisify(exec);
        
        let isCurrentlySharing = false;
        
        if (process.platform === 'darwin') {
          // macOS detection - multiple methods for better coverage
          try {
            // Method 1: Check running processes
            const { stdout: psOutput } = await execAsync('ps aux | grep -E "(zoom|teams|meet|skype|discord|slack|webex|chrome|firefox|safari|obs|quicktime)" | grep -v grep');
            isCurrentlySharing = screenSharingApps.some(app => 
              psOutput.toLowerCase().includes(app.toLowerCase())
            );
            
            // Method 2: Check for screen recording processes
            if (!isCurrentlySharing) {
              try {
                const { stdout: screenRecord } = await execAsync('ps aux | grep -i "screen.*record\\|record.*screen\\|share.*screen\\|screen.*share" | grep -v grep');
                isCurrentlySharing = screenRecord.length > 0;
              } catch (e) {
                // Ignore if command fails
              }
            }
            
            // Method 3: Check for specific Google Meet indicators
            if (!isCurrentlySharing) {
              try {
                const { stdout: meetCheck } = await execAsync('ps aux | grep -i "google.*meet\\|meet.*google\\|hangouts" | grep -v grep');
                isCurrentlySharing = meetCheck.length > 0;
              } catch (e) {
                // Ignore if command fails
              }
            }
            
          } catch (error) {
            console.log('macOS detection error:', error.message);
            isCurrentlySharing = false;
          }
        } else if (process.platform === 'win32') {
          // Windows detection - comprehensive process checking
          try {
            // Method 1: Check for video conferencing apps
            const { stdout: tasklistOutput } = await execAsync('tasklist /FO CSV | findstr /I "zoom.exe teams.exe chrome.exe firefox.exe edge.exe skype.exe discord.exe"');
            isCurrentlySharing = tasklistOutput.length > 0;
            
            // Method 2: Check for screen recording software
            if (!isCurrentlySharing) {
              try {
                const { stdout: recordApps } = await execAsync('tasklist /FO CSV | findstr /I "obs.exe bandicam.exe fraps.exe camtasia.exe"');
                isCurrentlySharing = recordApps.length > 0;
              } catch (e) {
                // Ignore if command fails
              }
            }
            
            // Method 3: Check for Google Meet in browser processes
            if (!isCurrentlySharing) {
              try {
                const { stdout: browserProcesses } = await execAsync('wmic process where "name=\'chrome.exe\' or name=\'firefox.exe\' or name=\'msedge.exe\'" get commandline /format:csv');
                isCurrentlySharing = browserProcesses.toLowerCase().includes('meet.google.com') || 
                                   browserProcesses.toLowerCase().includes('hangouts.google.com');
              } catch (e) {
                // Ignore if command fails
              }
            }
            
          } catch (error) {
            console.log('Windows detection error:', error.message);
            isCurrentlySharing = false;
          }
        }
        
        if (isCurrentlySharing && !isScreenSharing && !isManuallyHidden) {
          console.log('Screen sharing detected - hiding app from viewers');
          isCurrentlyScreenSharing = true;
          
          // Hide from screen sharing on macOS
          if (process.platform === 'darwin') {
            mainWindow.setVisibleOnAllWorkspaces(false, { visibleOnFullScreen: false });
          }
          
          // Enable content protection
          enableContentProtection();
          
          // Ensure window is still visible to user
          if (!mainWindow.isVisible()) {
            mainWindow.show();
          }
          
          isScreenSharing = true;
          
          // Notify the frontend about screen sharing status
          if (mainWindow && mainWindow.webContents) {
            mainWindow.webContents.send('screen-sharing-status', { 
              isScreenSharing: true, 
              message: 'App hidden from screen sharing - you can still use it!' 
            });
          }
        } else if (!isCurrentlySharing && isScreenSharing && !isManuallyHidden) {
          console.log('Screen sharing ended - restoring app visibility');
          isCurrentlyScreenSharing = false;
          
          // Show to screen sharing on macOS
          if (process.platform === 'darwin') {
            mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
          }
          
          // Disable content protection
          disableContentProtection();
          
          // Ensure window is visible to user
          if (!mainWindow.isVisible()) {
            mainWindow.show();
          }
          
          // Focus the window
          mainWindow.focus();
          
          isScreenSharing = false;
          
          // Notify the frontend about screen sharing status
          if (mainWindow && mainWindow.webContents) {
            mainWindow.webContents.send('screen-sharing-status', { 
              isScreenSharing: false, 
              message: 'Screen sharing ended - app restored to normal' 
            });
          }
        }
      } catch (error) {
        console.log('Screen sharing detection error:', error.message);
        // If detection fails, assume screen sharing is not active
        if (isScreenSharing) {
          console.log('Screen sharing detection failed - restoring app visibility');
          // Proper restoration
          if (process.platform === 'darwin') {
            mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
          }
          disableContentProtection();
          if (!mainWindow.isVisible()) {
            mainWindow.show();
          }
          mainWindow.focus();
          isScreenSharing = false;
        }
      }
    }
  }, 500);
}

// Function to enable content protection (prevents screen recording)
function enableContentProtection() {
  if (mainWindow && !isContentProtected) {
    try {
      // Enable content protection to prevent screen recording
      mainWindow.setContentProtection(true);
      isContentProtected = true;
      console.log('Content protection enabled - app protected from screen recording');
    } catch (error) {
      console.log('Failed to enable content protection:', error.message);
    }
  }
}

// Function to disable content protection
function disableContentProtection() {
  if (mainWindow && isContentProtected) {
    try {
      mainWindow.setContentProtection(false);
      isContentProtected = false;
      console.log('Content protection disabled');
    } catch (error) {
      console.log('Failed to disable content protection:', error.message);
    }
  }
}

// Function to create transparent overlay window
function createOverlayWindow() {
  if (overlayWindow) {
    overlayWindow.close();
  }
  
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  
  overlayWindow = new BrowserWindow({
    width: Math.min(1200, width * 0.8),
    height: Math.min(800, height * 0.8),
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    closable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      preload: path.join(__dirname, 'preload.js')
    },
    show: false
  });
  
  // Load the same content as main window
  const startUrl = isDev 
    ? 'http://localhost:3000' 
    : `file://${path.join(__dirname, '../build/index.html')}`;
  
  overlayWindow.loadURL(startUrl);
  
  // Position overlay over main window
  overlayWindow.setBounds(mainWindow.getBounds());
  
  // Handle focus - redirect to main window
  overlayWindow.on('focus', () => {
    if (mainWindow) {
      mainWindow.focus();
    }
  });
  
  overlayWindow.once('ready-to-show', () => {
    overlayWindow.show();
  });
  
  console.log('Overlay window created');
}

// Function to hide app from screen sharing using advanced techniques
function hideFromScreenSharing() {
  if (mainWindow) {
    try {
      // Method 1: Enable content protection
      enableContentProtection();
      
      // Method 2: Hide main window and show overlay
      mainWindow.hide();
      createOverlayWindow();
      
      // Method 3: Hide from workspaces on macOS
      if (process.platform === 'darwin') {
        mainWindow.setVisibleOnAllWorkspaces(false, { visibleOnFullScreen: false });
      }
      
      console.log('App hidden from screen sharing using advanced techniques');
    } catch (error) {
      console.log('Advanced hiding error:', error.message);
      // Fallback to basic hiding
      if (process.platform === 'darwin') {
        mainWindow.setVisibleOnAllWorkspaces(false, { visibleOnFullScreen: false });
      }
    }
  }
}

// Function to restore app visibility
function restoreFromScreenSharing(windowStateBeforeHiding) {
  if (mainWindow) {
    try {
      // Method 1: Close overlay window
      if (overlayWindow) {
        overlayWindow.close();
        overlayWindow = null;
      }
      
      // Method 2: Disable content protection
      disableContentProtection();
      
      // Method 3: Restore visibility on all workspaces (macOS)
      if (process.platform === 'darwin') {
        mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      }
      
      // Method 4: Restore window bounds if we have previous state
      if (windowStateBeforeHiding && windowStateBeforeHiding.bounds) {
        mainWindow.setBounds(windowStateBeforeHiding.bounds);
      } else {
        // Default to center of screen
        const { width, height } = screen.getPrimaryDisplay().workAreaSize;
        const windowWidth = Math.min(1200, width * 0.8);
        const windowHeight = Math.min(800, height * 0.8);
        mainWindow.setBounds({
          x: Math.floor((width - windowWidth) / 2),
          y: Math.floor((height - windowHeight) / 2),
          width: windowWidth,
          height: windowHeight
        });
      }
      
      // Method 5: Show and focus main window
      mainWindow.show();
      mainWindow.focus();
      
      // Method 6: Ensure proper taskbar behavior
      mainWindow.setSkipTaskbar(false);
      mainWindow.setAlwaysOnTop(false);
      
      console.log('App visibility restored to normal');
    } catch (error) {
      console.log('Restoration error:', error.message);
      // Fallback: just show the window
      mainWindow.show();
      mainWindow.focus();
    }
  }
}

// Function to create system tray
function createTray() {
  if (tray) {
    tray.destroy();
  }
  
  const iconPath = path.join(__dirname, 'assets/icon.png');
  tray = new Tray(iconPath);
  
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show App',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Hide from Screen Sharing',
      click: () => {
        if (mainWindow) {
          manuallyHideApp();
        }
      }
    },
    {
      label: 'Restore from Screen Sharing',
      click: () => {
        if (mainWindow) {
          manuallyShowApp();
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.quit();
      }
    }
  ]);
  
  tray.setToolTip('Cheats App - Screen Sharing Protection');
  tray.setContextMenu(contextMenu);
  
  // Double-click to show/hide
  tray.on('double-click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
  
  console.log('System tray created');
}

function createWindow() {
  // Get screen dimensions
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: Math.min(1200, width * 0.8),
    height: Math.min(800, height * 0.8),
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: false // Allow screen capture
    },
    titleBarStyle: 'hiddenInset',
    show: false,
    icon: path.join(__dirname, 'assets/icon.png'),
    // Enhanced hiding properties for screen sharing
    skipTaskbar: false,
    alwaysOnTop: false,
    // Additional properties to help with screen sharing detection
    transparent: false,
    frame: true,
    resizable: true,
    minimizable: true,
    maximizable: true,
    closable: true
  });

  const startUrl = isDev 
    ? 'http://localhost:3000' 
    : `file://${path.join(__dirname, '../build/index.html')}`;

  console.log('isDev:', isDev);
  console.log('startUrl:', startUrl);
  console.log('NODE_ENV:', process.env.NODE_ENV);
  console.log('npm_lifecycle_event:', process.env.npm_lifecycle_event);

  mainWindow.loadURL(startUrl);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    // Ensure app is visible to screen sharing by default
    if (process.platform === 'darwin') {
      mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
  });

  if (isDev) {
    mainWindow.webContents.openDevTools();
  }

  // Create system tray
  createTray();

  // Set up screen sharing detection and automatic hiding
  setupScreenSharingDetection();

  // Handle window closed
  mainWindow.on('closed', () => {
    if (overlayWindow) {
      overlayWindow.close();
    }
    if (tray) {
      tray.destroy();
    }
    mainWindow = null;
  });
}

// App event handlers
app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC handlers for screenshot functionality
ipcMain.handle('take-screenshot', async () => {
  console.log('take-screenshot IPC handler called');
  
  try {
    const { desktopCapturer } = require('electron');
    
    // Temporarily hide the window for clean screenshot
    if (mainWindow && !mainWindow.isDestroyed()) {
      console.log('Hiding window for screenshot...');
      mainWindow.hide();
      
      // Wait for window to be hidden
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    console.log('Getting desktop sources...');
    
    // Get screen sources (should not include our hidden window)
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1920, height: 1080 }
    });

    console.log('Found sources:', sources.length);
    
    // Restore window immediately after getting sources
    if (mainWindow && !mainWindow.isDestroyed()) {
      console.log('Restoring window...');
      mainWindow.show();
      mainWindow.focus();
    }
    
    if (sources.length > 0) {
      // Use the primary screen
      const primaryScreen = sources.find(source => source.name === 'Entire Screen') || sources[0];
      console.log('Using source:', primaryScreen.name);
      
      const pngData = primaryScreen.thumbnail.toPNG();
      console.log('Screenshot data size:', pngData.length, 'bytes');
      
      return pngData;
    }
    
    // If no sources found
    console.log('No screen sources found');
    throw new Error('No screen sources available. Please check screen recording permissions in System Preferences > Security & Privacy > Privacy > Screen Recording.');
    
  } catch (error) {
    console.error('Screenshot error:', error);
    
    // Make sure to restore window even if there's an error
    if (mainWindow && !mainWindow.isDestroyed()) {
      console.log('Restoring window after error...');
      mainWindow.show();
      mainWindow.focus();
    }
    
    throw error;
  }
});

// IPC handler for saving files
ipcMain.handle('save-file', async (event, content, filename) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: filename,
      filters: [
        { name: 'Text Files', extensions: ['txt'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });

    if (!result.canceled && result.filePath) {
      fs.writeFileSync(result.filePath, content, 'utf8');
      return { success: true, path: result.filePath };
    }
    
    return { success: false, message: 'Save cancelled' };
  } catch (error) {
    console.error('Save file error:', error);
    return { success: false, message: error.message };
  }
});

// IPC handler for getting downloads folder
ipcMain.handle('get-downloads-folder', () => {
  return app.getPath('downloads');
});

// Simple function to manually hide app (for toggle button)
function manuallyHideApp() {
  if (mainWindow) {
    try {
      // Method 1: Hide from workspaces on macOS (this hides from screen sharing)
      if (process.platform === 'darwin') {
        mainWindow.setVisibleOnAllWorkspaces(false, { visibleOnFullScreen: false });
      }
      
      // Method 2: Enable content protection to prevent screen recording
      enableContentProtection();
      
      isManuallyHidden = true;
      console.log('App manually hidden from screen sharing - you can still see it');
      return { success: true, message: 'App hidden from screen sharing' };
    } catch (error) {
      console.log('Manual hide error:', error.message);
      return { success: false, message: error.message };
    }
  }
  return { success: false, message: 'No main window found' };
}

// Simple function to manually show app (for toggle button)
function manuallyShowApp() {
  if (mainWindow) {
    try {
      // Method 1: Show to workspaces on macOS (this makes it visible to screen sharing)
      if (process.platform === 'darwin') {
        mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      }
      
      // Method 2: Disable content protection to allow screen recording
      disableContentProtection();
      
      // Method 3: Bring window to front (multiple methods for Chrome compatibility)
      mainWindow.show();
      mainWindow.focus();
      
      // Additional methods for Chrome/Google Meet compatibility
      if (process.platform === 'darwin') {
        // Bring to front and make key window on macOS
        mainWindow.setAlwaysOnTop(true);
        mainWindow.setAlwaysOnTop(false);
        
        // Force activation
        app.focus({ steal: true });
      } else {
        // For Windows/Linux
        mainWindow.moveTop();
      }
      
      isManuallyHidden = false;
      console.log('App manually shown to screen sharing');
      return { success: true, message: 'App visible to screen sharing' };
    } catch (error) {
      console.log('Manual show error:', error.message);
      return { success: false, message: error.message };
    }
  }
  return { success: false, message: 'No main window found' };
}

// IPC handlers for manual screen sharing control
ipcMain.handle('manual-hide-app', () => {
  return manuallyHideApp();
});

ipcMain.handle('manual-show-app', () => {
  return manuallyShowApp();
});

// Toggle function for easy frontend use
ipcMain.handle('toggle-app-visibility', () => {
  if (isManuallyHidden) {
    return manuallyShowApp();
  } else {
    return manuallyHideApp();
  }
});

ipcMain.handle('get-app-visibility-status', () => {
  return {
    isManuallyHidden: isManuallyHidden,
    isVisible: mainWindow ? mainWindow.isVisible() : false,
    isScreenSharing: isCurrentlyScreenSharing
  };
});

// Global shortcuts
app.whenReady().then(() => {
  // Register screenshot shortcut
  const screenshotShortcut = process.platform === 'darwin' ? 'Cmd+H' : 'Ctrl+H';
  globalShortcut.register(screenshotShortcut, () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('trigger-screenshot');
      } catch (error) {
        console.error('Error sending screenshot trigger:', error);
      }
    }
  });
  
  // Register manual hide/show shortcut
  const hideShortcut = process.platform === 'darwin' ? 'Cmd+Shift+H' : 'Ctrl+Shift+H';
  globalShortcut.register(hideShortcut, () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        if (isManuallyHidden) {
          manuallyShowApp();
          console.log('App manually restored via shortcut');
        } else {
          manuallyHideApp();
          console.log('App manually hidden via shortcut');
        }
      } catch (error) {
        console.error('Error in hide/show shortcut:', error);
      }
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  // Cleanup audio service
  audioService.cleanup();
});

// IPC handlers for audio functionality
ipcMain.handle('start-audio-recording', async () => {
  return await audioService.startRecording();
});

ipcMain.handle('stop-audio-recording', async () => {
  return await audioService.stopRecording();
});

ipcMain.handle('cancel-audio-recording', async () => {
  return await audioService.cancelRecording();
});

ipcMain.handle('get-audio-service-status', () => {
  return audioService.getStatus();
});
