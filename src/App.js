import React, { useState, useRef, useEffect, useCallback } from 'react';
import WorkerTermsGate from './components/WorkerTermsGate';
import ThemeToggle from './components/ThemeToggle';
import './App.css';
import './styles/theme.css';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import ConfirmDialog from './components/ConfirmDialog';
import Dashboard from './components/Dashboard';
import AdminDashboard from './components/AdminDashboard';
import GitukuFurniture from './components/GitukuFurniture';
import TranscriptionDetail from './components/TranscriptionDetail';
import RichTextEditor from './components/RichTextEditor';
import TranscriptEditor from './components/TranscriptEditor';
import EditorDemo from './components/EditorDemo';
import TranscribeProgress from './components/TranscribeProgress';
import RecordingPlayer from './components/RecordingPlayer';
import FeedbackModal from './components/FeedbackModal';
import FloatingWhatsApp from './components/FloatingWhatsApp';
import { canUserTranscribe, updateUserUsage, saveTranscription, updateTranscription, updateUserPlan, saveFeedback, notifyFeedbackSubmitted } from './userService'; // Removed createUserProfile
import {
  runCreditBackfill,
  fetchCreditBalance,
  fetchCreditQuote,
  describeCredits,
  spendableCredits,
  frozenCredits,
  creditsAreFrozen,
  creditsRunningLow,
  creditsExhausted,
  spendableFor,
  isOnCreditsOnly,
} from './creditsService';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, Link } from 'react-router-dom';
import PrivacyPolicy from './components/PrivacyPolicy';
import Faq from './components/Faq';
import TermsOfService from './components/TermsOfService';
import RefundPolicy from './components/RefundPolicy';
import Landing from './components/Landing';
import Login from './components/Login';
import AnimatedBroadcastBoard from './components/AnimatedBroadcastBoard';
import AskTypeMyworDz from './components/AskTypeMyworDz';
import { AskProvider } from './components/AskContext';
import AskChatList from './components/AskChatList';
import Settings from './components/Settings';
import Referrals from './components/Referrals';
import Pricing, { PublicPricing } from './components/Pricing';
import AskPanel from './components/AskPanel';
import HumanTranscription from './components/HumanTranscription';
import HumanJobWorkspace from './components/HumanJobWorkspace';
import CreditHistory from './components/CreditHistory';
import TraineeDashboard from './components/TraineeDashboard';
import TraineeSignup from './components/TraineeSignup';
import TypingPractice from './components/TypingPractice';
import FormatWithGuidelines from './components/FormatWithGuidelines';
import DocumentConverter from './components/DocumentConverter';
import GuidelinesPage from './components/GuidelinesPage';
import NotificationsCenter, { NotificationAlert } from './components/NotificationsCenter';
import { isPaidAIUser } from './aiAccess';
import { db } from './firebase';
import { doc, getDoc, onSnapshot } from './lib/ownstore';
import { isAdminEmail, isHumanJobAdminEmail, hasFreeAccess } from './adminEmails';
import { recordPageView } from './analyticsService';
import * as recordingBackup from './utils/recordingBackup';
import { formatRecorderShortcut, matchesRecorderShortcut, readRecorderShortcut } from './recorderShortcut';


// UPDATED Configuration - RE-ADDED Render Whisper URL
// MODIFIED: Use the new Railway Backend URL
const RAILWAY_BACKEND_URL = process.env.REACT_APP_RAILWAY_BACKEND_URL || 'https://backendforrailway-production-7128.up.railway.app';
const PADDLE_CONFIG_URL = `${RAILWAY_BACKEND_URL}/paddle-config`;

// TypeScribe (the Windows recorder/player) shows this app in its right-hand panel.
// It opens the page with ?app=typescribe; remember that for the whole session so
// sign-in redirects and navigation keep the compact, panel-friendly behaviour.
const IS_TYPESCRIBE = (() => {
  try {
    if (new URLSearchParams(window.location.search).get('app') === 'typescribe') {
      window.sessionStorage.setItem('tmwd_typescribe', '1');
    }
    const on = window.sessionStorage.getItem('tmwd_typescribe') === '1' || !!(window.chrome && window.chrome.webview);
    if (on) document.documentElement.classList.add('typescribe-embed');
    return on;
  } catch (e) { return false; }
})();
const SCRIBE_MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wma: 'audio/x-ms-wma' };
const AFRICA_PAYMENT_COUNTRIES = new Set(['KE', 'NG', 'GH', 'ZA', 'OTHER_AFRICA']);
const NOTIFICATION_SOUND_PREFERENCE_KEY = 'tmwd_notification_sounds';
const NOTIFICATION_SOUND_URL = `${(process.env.PUBLIC_URL || '').replace(/\/$/, '')}/notification.mp3`;
let notificationAudioContext = null;
let notificationAudioBuffer = null;
let notificationAudioBufferPromise = null;
let notificationSoundUntil = 0;
let notificationSources = [];
let notificationSoundPending = false;
let notificationStopCount = 0;
const NOTIFICATION_SYNC_CHANNEL = 'tmwd-notification-sync';
const NOTIFICATION_SYNC_KEY = 'tmwd_notification_dismiss_all';

const notificationSoundsEnabled = () => {
  try { return window.localStorage.getItem(NOTIFICATION_SOUND_PREFERENCE_KEY) !== 'off'; } catch { return true; }
};

const stopNotificationSound = () => {
  notificationStopCount += 1;
  notificationSoundUntil = 0;
  notificationSoundPending = false;
  notificationSources.forEach((source) => {
    try { source.stop(); } catch { /* It may already have ended. */ }
  });
  notificationSources = [];
};

const loadNotificationAudioBuffer = () => {
  if (!notificationAudioContext) return Promise.resolve(null);
  if (notificationAudioBuffer) return Promise.resolve(notificationAudioBuffer);
  if (!notificationAudioBufferPromise) {
    notificationAudioBufferPromise = fetch(NOTIFICATION_SOUND_URL, { cache: 'force-cache' })
      .then((response) => {
        if (!response.ok) throw new Error('Notification sound could not be loaded.');
        return response.arrayBuffer();
      })
      .then((bytes) => notificationAudioContext.decodeAudioData(bytes))
      .then((buffer) => {
        notificationAudioBuffer = buffer;
        return buffer;
      })
      .catch(() => {
        notificationAudioBufferPromise = null;
        return null;
      });
  }
  return notificationAudioBufferPromise;
};

const unlockNotificationSounds = () => {
  if (typeof window === 'undefined') return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    notificationAudioContext = notificationAudioContext || new AudioContextClass();
    const context = notificationAudioContext;
    const resume = context.state === 'suspended' ? context.resume() : Promise.resolve();
    resume.then(() => {
      if (notificationSoundPending && context.state === 'running' && notificationSoundsEnabled()) {
        notificationSoundPending = false;
        void playNotificationSound();
      }
    }).catch(() => {});
    void loadNotificationAudioBuffer();
  } catch { /* Sound is optional; in-app alerts remain available. */ }
};

const playNotificationSound = async () => {
  if (!notificationSoundsEnabled()) return;
  const context = notificationAudioContext;
  if (!context) {
    notificationSoundPending = true;
    return;
  }
  if (context.state === 'suspended') {
    notificationSoundPending = true;
    context.resume().then(() => {
      if (notificationSoundPending && context.state === 'running' && notificationSoundsEnabled()) {
        notificationSoundPending = false;
        void playNotificationSound();
      }
    }).catch(() => {});
    return;
  }
  if (context.state !== 'running') {
    notificationSoundPending = true;
    return;
  }
  try {
    const buffer = await loadNotificationAudioBuffer();
    if (!buffer || !notificationSoundsEnabled() || context.state !== 'running') {
      notificationSoundPending = false;
      return;
    }
    const start = context.currentTime + 0.04;
    // All alert types share one 30-second WAV ring; never stack overlapping loops.
    if (context.currentTime < notificationSoundUntil) {
      notificationSoundPending = false;
      return;
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    gain.gain.setValueAtTime(0.72, start);
    gain.gain.setValueAtTime(0.72, start + 29.7);
    gain.gain.linearRampToValueAtTime(0, start + 30);
    source.connect(gain);
    gain.connect(context.destination);
    notificationSoundUntil = start + 30;
    notificationSoundPending = false;
    notificationSources = [source];
    source.onended = () => {
      notificationSources = notificationSources.filter((item) => item !== source);
      if (context.currentTime >= notificationSoundUntil - 0.1) notificationSoundUntil = 0;
    };
    source.start(start);
    source.stop(start + 30.02);
  } catch {
    notificationSoundPending = true;
  }
};

// Persistent work alerts are sourced from the authenticated notification feed.
// Helper function to determine if a user has access to AI features
const initialsOf = (nameOrEmail) => {
  if (!nameOrEmail) return '?';
  const cleaned = String(nameOrEmail).trim();
  const namePart = cleaned.includes('@') ? cleaned.split('@')[0] : cleaned;
  const words = namePart.replace(/[._-]+/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
};

// Copied Notification Component - Remains here as it's a UI element not tied to auth context messages
const CopiedNotification = ({ isVisible }) => {
  return (
    <div
      style={{
        position: 'fixed',
        bottom: '20px',
        left: '50%',
        transform: `translateX(-50%) translateY(${isVisible ? '0' : '50px'})`,
        opacity: isVisible ? 1 : 0,
        transition: 'all 0.3s ease-in-out',
        backgroundColor: '#4CAF50', // Green background
        color: 'white',
        padding: '10px 20px',
        borderRadius: '5px',
        boxShadow: '0 2px 10px rgba(0,0,0,0.2)',
        zIndex: 1000,
        pointerEvents: 'none', // Allow clicks to pass through
      }}
    >
       Copied to clipboard!
    </div>
  );
};
function AppContent() {
  const navigate = useNavigate();
  // Removed signInWithGoogle as it's not used in AppContent
  const { currentUser, logout, userProfile, refreshUserProfile, showMessage, clearMessage, loading: authLoading } = useAuth();
  
  // Utility functions
  const recBtnStyle = (kind, disabled, small) => ({
    fontFamily: 'inherit',
    fontWeight: 600,
    fontSize: small ? '13px' : '15px',
    padding: small ? '5px 12px' : '12px 20px',
    borderRadius: '8px',
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.4 : 1,
    border: '1px solid ' + (kind === 'go' ? '#28a745' : kind === 'stop' ? '#14161a' : kind === 'alt' ? '#5b44cf' : '#e5e6ea'),
    background: kind === 'go' ? '#28a745' : kind === 'stop' ? '#14161a' : '#fff',
    color: kind === 'go' || kind === 'stop' ? '#fff' : kind === 'alt' ? '#5b44cf' : '#858a95'
  });

  const formatTime = (seconds) => {
    const n = Number(seconds);
    if (!Number.isFinite(n) || n < 0) return '0:00';
    const mins = Math.floor(n / 60);
    const secs = Math.floor(n % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const simulateProgress = (setter, intervalTime, maxProgress = 100) => { 
    setter(0);
    const interval = setInterval(() => {
      setter(prev => {
        if (maxProgress === -1) { 
          return (prev + (Math.random() * 5 + 1)) % 100;
        }
        return prev + Math.random() * 10; 
      });
    }, intervalTime);
    return interval; 
  };
  // State declarations
  const [selectedFile, setSelectedFile] = useState(null);
  // Keep the last valid admin microphone recording available to compatible
  // Human Work upload panels while the app stays open. It is owned by the
  // admin UID and never exposed to another signed-in account.
  const [adminRecordedAudio, setAdminRecordedAudio] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [status, setStatus] = useState('idle');
  const [transcription, setTranscription] = useState('');
  // Per-line timings from the service, when it supplies them. Lets the
  // proofreading editor jump the audio to any line.
  const [transcriptSegments, setTranscriptSegments] = useState(null);
  // How much of the file has actually reached the server, and which stage the
  // job is at. The upload figure is measured, not guessed.
  const [uploadPercent, setUploadPercent] = useState(0);
  const [transcribePhase, setTranscribePhase] = useState('uploading');
  const [isUploading, setIsUploading] = useState(false);
  // Removed uploadProgress state and its setter
  // Removed transcriptionProgress state and its setter
  const [currentView, setCurrentView] = useState('transcribe');
  const [selectedHumanJobId, setSelectedHumanJobId] = useState('');
  const [selectedHumanSegmentId, setSelectedHumanSegmentId] = useState('');
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationTab, setNotificationTab] = useState('all');
  const [notificationThreadId, setNotificationThreadId] = useState('');
  const notificationRungLocalRef = useRef(new Map());
  const notificationDismissedLocalRef = useRef(new Set());
  const notificationPollInFlightRef = useRef(false);
  const notificationUidRef = useRef('');
  const notificationsRef = useRef([]);
  useEffect(() => { notificationsRef.current = notifications; }, [notifications]);

  // A referral link looks like typemywordz.ai/?ref=CODE. Whoever clicked it
  // might not sign up for several minutes, so the code is stashed until a
  // brand-new account actually gets created (see userService.createUserProfile),
  // then cleared. It is never applied to an existing account.
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get('ref');
      if (ref && /^[A-Za-z0-9]{4,12}$/.test(ref)) {
        window.localStorage.setItem('tm_referral_code', ref.toUpperCase());
      }
    } catch {
      // Referral capture is best-effort only; it must never block the app loading.
    }
  }, []);

  useEffect(() => {
    const stopWhenMuted = () => { if (!notificationSoundsEnabled()) stopNotificationSound(); };
    window.addEventListener('tmwd-notification-sounds-changed', stopWhenMuted);
    return () => window.removeEventListener('tmwd-notification-sounds-changed', stopWhenMuted);
  }, []);

  useEffect(() => {
    const silenceOnAlertClick = (event) => {
      const target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('[class*="notification"], [class*="tm-notif"], [class*="tm-msg"]')) stopNotificationSound();
    };
    window.addEventListener('click', silenceOnAlertClick, true);
    return () => window.removeEventListener('click', silenceOnAlertClick, true);
  }, []);

  useEffect(() => {
    if (currentView === 'messages' || currentView === 'human_worker' || currentView === 'human_ops') stopNotificationSound();
  }, [currentView]);

  useEffect(() => {
    const unlock = () => {
      unlockNotificationSounds();
      if (notificationAudioContext?.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    // Keep retrying until the browser accepts the first user-gesture unlock;
    // removing the only listener after a rejected resume made sound fail silently.
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, []);

  const refreshUnreadMessageCount = useCallback(async () => {
    if (!currentUser) {
      notificationUidRef.current = '';
      notificationRungLocalRef.current.clear();
      notificationDismissedLocalRef.current.clear();
      setUnreadMessageCount(0);
      setNotifications([]);
      setNotificationsLoading(false);
      stopNotificationSound();
      return;
    }
    if (notificationPollInFlightRef.current) return;
    if (notificationUidRef.current !== currentUser.uid) {
      notificationUidRef.current = currentUser.uid;
      notificationRungLocalRef.current.clear();
      notificationDismissedLocalRef.current.clear();
      setNotifications([]);
      setUnreadMessageCount(0);
      setNotificationsLoading(true);
    }
    notificationPollInFlightRef.current = true;
    const stopCountAtStart = notificationStopCount;
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch(`${RAILWAY_BACKEND_URL}/api/notifications`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      const data = await response.json().catch(() => ({}));
      const serverItems = Array.isArray(data.notifications) ? data.notifications : [];
      const serverNow = Date.parse(data.server_time || '') || Date.now();
      const dismissedIds = notificationDismissedLocalRef.current;
      const serverIds = new Set(serverItems.map((item) => item.id));
      dismissedIds.forEach((id) => { if (!serverIds.has(id)) dismissedIds.delete(id); });
      const localReadAt = new Date(serverNow).toISOString();
      const items = serverItems.map((item) => {
        if (item.read_at) {
          dismissedIds.delete(item.id);
          return item;
        }
        if (!dismissedIds.has(item.id)) return item;
        fetch(`${RAILWAY_BACKEND_URL}/api/notifications/${encodeURIComponent(item.id)}/read`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
        return { ...item, read_at: localReadAt };
      });
      const locallyDismissedUnread = serverItems.reduce((total, item) => {
        if (!dismissedIds.has(item.id) || item.read_at) return total;
        const isMessage = item.kind === 'direct_message' || item.kind === 'job_message';
        return total + (isMessage ? Math.max(1, Number(item.unread_count) || 1) : 1);
      }, 0);
      setNotifications(items);
      // Another tab or browser may have cancelled the alerts; silence this one too.
      if (!items.some((item) => !item.read_at)) stopNotificationSound();
      setUnreadMessageCount(Math.max(0, (Number(data.unread_count) || 0) - locallyDismissedUnread));
      setNotificationsLoading(false);

      const dueToRing = items.filter((item) => {
        if (item.read_at || item.action_completed_at || dismissedIds.has(item.id)) return false;
        const serverLastRung = Date.parse(item.last_rung_at || '') || 0;
        const localLastRung = notificationRungLocalRef.current.get(item.id) || 0;
        const lastRung = Math.max(serverLastRung, localLastRung);
        if (item.kind === 'job_available') return !lastRung;
        return !lastRung || serverNow - lastRung >= 5 * 60 * 1000;
      });
      if (dueToRing.length && notificationSoundsEnabled()) {
        // If the worker clicked or opened alerts while this refresh was in
        // flight, do not start a sound they have just silenced.
        if (notificationStopCount === stopCountAtStart) playNotificationSound();
        dueToRing.forEach((item) => {
          notificationRungLocalRef.current.set(item.id, serverNow);
          fetch(`${RAILWAY_BACKEND_URL}/api/notifications/${encodeURIComponent(item.id)}/ringed`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => {});
        });
      }
    } catch {
      // A quiet refresh failure must not interrupt work. The next poll retries.
    } finally {
      notificationPollInFlightRef.current = false;
    }
  }, [currentUser]);

  useEffect(() => {
    refreshUnreadMessageCount();
    const refresh = () => refreshUnreadMessageCount();
    const interval = window.setInterval(() => { if (!document.hidden) refresh(); }, 12000);
    // While a sound is playing, check more often so a cancel made in another
    // browser silences this one within a couple of seconds.
    const fastInterval = window.setInterval(() => { if (notificationSources.length && !document.hidden) refresh(); }, 2500);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      window.clearInterval(fastInterval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refreshUnreadMessageCount]);

  useEffect(() => {
    recordPageView(`${window.location.pathname}#${currentView}`);
  }, [currentView]);
  // Clicking "New transcription" while a finished transcript is still on
  // screen used to do nothing visible, so clients clicked it repeatedly and
  // then lost the screen anyway. Now it genuinely clears the workspace, and
  // asks first, because the wording is what stops the panic: the transcript
  // is already saved in Dashboard.
  const [confirmingNew, setConfirmingNew] = useState(false);
  // True when a transcript is sitting in the workspace but the client is
  // looking at some other page. Used to point them back to it rather than
  // letting them start again by mistake.
  const workInProgress = !!transcription && currentView !== 'transcribe';
  const [audioDuration, setAudioDuration] = useState(0);
  const [isRecording, setIsRecording] = useState(false); // Corrected to boolean
  // What to do with a take once recording stops: the client is asked rather
  // than the app deciding for them.
  const [recordingChoice, setRecordingChoice] = useState(false);
  // Whether the take currently in hand has been saved to the client's machine.
  // Used to warn before it would be lost.
  const [takeSaved, setTakeSaved] = useState(false);
  const [savingTake, setSavingTake] = useState(false);
  const [confirmReRecord, setConfirmReRecord] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioDetected, setAudioDetected] = useState(false);
  const [silencePaused, setSilencePaused] = useState(false);
  const [autoPauseEnabled, setAutoPauseEnabled] = useState(false);
  const [downloadFormat, setDownloadFormat] = useState('mp3');
  const [manualPaused, setManualPaused] = useState(false);
  const [recMarks, setRecMarks] = useState([]);
  const [recQuality, setRecQuality] = useState('speech');
  const recQualityRef = useRef('speech');
  const [recPreviewUrl, setRecPreviewUrl] = useState('');
  const [backupFound, setBackupFound] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const handoffCheckedRef = useRef(false);
  const [copiedMessageVisible, setCopiedMessageVisible] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('en'); 
  const [speakerLabelsEnabled, setSpeakerLabelsEnabled] = useState(false);
  // Set when a transcription is blocked by the client's plan. Shown as a calm
  // panel on the page rather than a warning followed by a forced redirect.
  const [planBlock, setPlanBlock] = useState(null);
  // Cancelling a transcription that is already running throws away work,
  // so it asks first.
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const uploadInFlightRef = useRef(false);
  const recordingExtensionRef = useRef('webm');

  // The brand screen only appears if the wait is long enough to notice.
  // Under about half a second the page simply stays quiet, so a returning
  // client goes straight to their workspace with nothing flashing in between.
  const [bootVisible, setBootVisible] = useState(false);
  useEffect(() => {
    if (!authLoading) {
      setBootVisible(false);
      return undefined;
    }
    const t = setTimeout(() => setBootVisible(true), 450);
    return () => clearTimeout(t);
  }, [authLoading]);
  // State to store the latest completed transcription for AI Assistant
  const [latestTranscription, setLatestTranscription] = useState(''); 

  // Payment states
  // Removed convertedAmounts and setConvertedAmounts as they were unused
  
  
  // Refs
  const mediaRecorderRef = useRef(null);
  const recordingIntervalRef = useRef(null);
  const recordedAudioBlobRef = useRef(null);
  const recordingAudioContextRef = useRef(null);
  const recordingAnalyserRef = useRef(null);
  const recordingSourceRef = useRef(null);
  const recordingAnimationFrameRef = useRef(null);
  const autoPauseEnabledRef = useRef(false);
  const recordingPausedRef = useRef(false);
  const silenceStartedAtRef = useRef(null);
  const speechStartedAtRef = useRef(null); 
  const abortControllerRef = useRef(null);
  // Notification state is sourced from the persistent feed above.
  const transcriptionIntervalRef = useRef(null);
  const statusCheckTimeoutRef = useRef(null);
  const isCancelledRef = useRef(false);
  const accountRef = useRef(null);

  const stopRecordingMonitor = useCallback(() => {
    if (recordingAnimationFrameRef.current !== null) {
      cancelAnimationFrame(recordingAnimationFrameRef.current);
      recordingAnimationFrameRef.current = null;
    }
    if (recordingSourceRef.current) {
      try { recordingSourceRef.current.disconnect(); } catch (e) { /* already disconnected */ }
      recordingSourceRef.current = null;
    }
    if (recordingAudioContextRef.current) {
      recordingAudioContextRef.current.close().catch(() => {});
      recordingAudioContextRef.current = null;
    }
    recordingAnalyserRef.current = null;
    recordingPausedRef.current = false;
    silenceStartedAtRef.current = null;
    speechStartedAtRef.current = null;
    setAudioLevel(0);
    setAudioDetected(false);
    setSilencePaused(false);
  }, []);

  useEffect(() => { recQualityRef.current = recQuality; }, [recQuality]);

  useEffect(() => {
    autoPauseEnabledRef.current = autoPauseEnabled;
    if (!autoPauseEnabled && recordingPausedRef.current && mediaRecorderRef.current?.state === 'paused') {
      mediaRecorderRef.current.resume();
      recordingPausedRef.current = false;
      setSilencePaused(false);
    }
  }, [autoPauseEnabled]);

  // Admin list lives in src/adminEmails.js so it cannot drift from the backend.
  const isAdmin = isAdminEmail(currentUser?.email);
  const isHumanJobAdmin = isHumanJobAdminEmail(currentUser?.email);
  const profileRole = String(userProfile?.role || userProfile?.user_type || '').toLowerCase();
  const isTrainee = !isAdmin && profileRole === 'trainee' && userProfile?.trainingRoomAccess === true && userProfile?.workerApproved !== true;
  const isWorker = !isAdmin && (['worker', 'transcriber'].includes(profileRole) || userProfile?.workerApproved === true);

  // "/?view=human_ops" is what the Human Work link opens in a new tab.
  useEffect(() => {
    if (!currentUser || !userProfile) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') !== 'human_ops') return;
    if (isHumanJobAdminEmail(currentUser.email)) setCurrentView('human_ops');
    window.history.replaceState({}, document.title, window.location.pathname);
  }, [currentUser, userProfile]);


  // The unified notification feed now owns job, message, and assignment alerts.

  // A trainee registration is not a normal client account. Until the
  // provider confirms payment, keep the account on the payment screen only.
  const traineePaymentPending = Boolean(
    !isAdmin &&
    userProfile &&
    userProfile.trainingRoomAccess !== true &&
    (userProfile.traineeStatus === 'payment_pending' || userProfile.trainingPaymentStatus === 'pending')
  );
  // Free access covers the admin and the complimentary accounts. Anything that
  // asks a client to pay must check this, not isAdmin, or a complimentary
  // account starts seeing Upgrade and See plans.
  const hasComplimentaryAccess = hasFreeAccess(currentUser?.email);

  // Cancel clears every alert and silences every sound, in this tab, in the
  // account's other tabs (BroadcastChannel plus a storage event as a fallback)
  // and, through the server, in any other browser signed in to the account.
  const silenceAlertsLocally = useCallback((ids) => {
    stopNotificationSound();
    const readAt = new Date().toISOString();
    const idSet = new Set(ids);
    ids.forEach((id) => notificationDismissedLocalRef.current.add(id));
    setNotifications((previous) => previous.map((entry) => (idSet.has(entry.id) && !entry.read_at ? { ...entry, read_at: readAt } : entry)));
  }, []);

  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) return undefined;
    const handle = (payload) => {
      if (!payload || payload.uid !== uid) return;
      silenceAlertsLocally(Array.isArray(payload.ids) ? payload.ids : []);
      refreshUnreadMessageCount();
    };
    let channel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
        channel.onmessage = (event) => handle(event.data);
      }
    } catch { channel = null; }
    const onStorage = (event) => {
      if (event.key !== NOTIFICATION_SYNC_KEY || !event.newValue) return;
      try { handle(JSON.parse(event.newValue)); } catch { /* ignore a malformed sync note */ }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) channel.close();
    };
  }, [currentUser, silenceAlertsLocally, refreshUnreadMessageCount]);

  const dismissNotification = useCallback((item) => {
    stopNotificationSound();
    const active = notificationsRef.current.filter((entry) => !entry.read_at);
    const targets = item?.id && !active.some((entry) => entry.id === item.id) ? [...active, item] : active;
    const ids = targets.map((entry) => entry.id).filter(Boolean);
    if (!ids.length) return;
    silenceAlertsLocally(ids);
    const unreadToClear = targets.reduce((total, entry) => {
      const isMessage = entry.kind === 'direct_message' || entry.kind === 'job_message';
      return total + (isMessage ? Math.max(1, Number(entry.unread_count) || 1) : 1);
    }, 0);
    setUnreadMessageCount((previous) => Math.max(0, previous - unreadToClear));
    if (!currentUser) return;
    const note = { uid: currentUser.uid, ids, at: Date.now() };
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
        channel.postMessage(note);
        channel.close();
      }
    } catch { /* the storage event below covers it */ }
    try { window.localStorage.setItem(NOTIFICATION_SYNC_KEY, JSON.stringify(note)); } catch { /* optional */ }
    currentUser.getIdToken().then((token) => fetch(`${RAILWAY_BACKEND_URL}/api/notifications/read-all`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ids }),
    }).then((response) => {
      if (response.ok) return null;
      return Promise.all(ids.map((id) => fetch(`${RAILWAY_BACKEND_URL}/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })));
    })).then(() => refreshUnreadMessageCount()).catch(() => {});
  }, [currentUser, refreshUnreadMessageCount, silenceAlertsLocally]);

  const openNotification = useCallback((item) => {
    stopNotificationSound();
    const notificationId = item?.id;
    const isMessage = item?.kind === 'direct_message' || item?.kind === 'job_message';
    if (notificationId) {
      notificationDismissedLocalRef.current.add(notificationId);
      const readAt = new Date().toISOString();
      setNotifications((previous) => previous.map((entry) => entry.id === notificationId ? { ...entry, read_at: readAt } : entry));
      const unreadToClear = isMessage ? Math.max(1, Number(item.unread_count) || 1) : 1;
      setUnreadMessageCount((previous) => Math.max(0, previous - unreadToClear));
      if (currentUser) {
        currentUser.getIdToken().then((token) => fetch(`${RAILWAY_BACKEND_URL}/api/notifications/${encodeURIComponent(notificationId)}/read`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}` },
        })).then(() => refreshUnreadMessageCount()).catch(() => {});
      }
    }
    if (isMessage || item?.route === 'messages') {
      setNotificationTab(isMessage ? 'messages' : 'all');
      setNotificationThreadId(item?.thread_id || '');
      setCurrentView('messages');
      return;
    }
    if (item?.job_id) setSelectedHumanJobId(item.job_id);
    if (item?.route === 'human_worker' || item?.route === 'human_ops' || item?.route === 'human_job') setSelectedHumanSegmentId(item?.target_id || '');
    if (item?.route === 'human_worker') setCurrentView('human_worker');
    else if (item?.route === 'human_ops') setCurrentView('human_ops');
    else if (item?.route === 'human_job') setCurrentView('human_job');
    else if (item?.route === 'trainee') setCurrentView('trainee');
    else setCurrentView('messages');
  }, [currentUser, refreshUnreadMessageCount]);

  const activeNotificationAlerts = notifications
    .filter((item) => !item.read_at)
    .sort((left, right) => String(right.created_at || '').localeCompare(String(left.created_at || '')));

  // A paid trainee should land directly in Training Room after account creation,
  // and must never be routed through the ordinary client workspace first.
  useEffect(() => {
    if (!currentUser || !isTrainee) return;
    if (currentView === 'human_transcripts' || currentView === 'human_worker') setCurrentView('trainee');
    const params = new URLSearchParams(window.location.search);
    if (params.get('open') !== 'training-room') return;
    setCurrentView('trainee');
    window.history.replaceState({}, document.title, window.location.pathname);
  }, [currentUser, currentView, isTrainee]);

  // The credit balance, as the server reports it. The browser never works
  // this out for itself; it asks and shows the answer.
  const [creditBalance, setCreditBalance] = useState(null);

  const refreshCredits = useCallback(async () => {
    if (!currentUser) { setCreditBalance(null); return null; }
    const bal = await fetchCreditBalance(currentUser.uid, currentUser.email, currentUser);
    setCreditBalance(bal);
    return bal;
  }, [currentUser]);

  // On sign-in, move the account off the old hours system and onto credits,
  // then read the balance. The conversion does its work once and ignores
  // every call after, so running it on every sign-in is safe and means no
  // client is ever left on the old system.
  //
  // This deliberately waits for userProfile rather than firing on currentUser
  // alone. currentUser is set the instant Firebase Auth resolves, which for a
  // brand-new account is before its Firestore profile document has actually
  // been written. Calling the backfill that early found no profile to read,
  // silently did nothing, and left a fresh signup looking like it had zero
  // credits until the next full reload. Waiting for userProfile guarantees
  // the account exists server-side before we ask it to convert or report a
  // balance, and it is retried with a short backoff in case the profile
  // write is still committing when this first runs.
  useEffect(() => {
    let cancelled = false;
    if (!currentUser) { setCreditBalance(null); return undefined; }
    if (!userProfile) return undefined;
    (async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (cancelled) return;
        const backfillResult = await runCreditBackfill(currentUser.uid, currentUser.email);
        if (cancelled) return;
        const bal = await fetchCreditBalance(currentUser.uid, currentUser.email, currentUser);
        if (cancelled) return;
        if (bal) setCreditBalance(bal);
        // A genuinely fresh, unpaid free account with a zero balance and no
        // record of the trial being granted yet almost always means the
        // profile write had not landed when we asked. Retry briefly rather
        // than leaving the client staring at "no credits left".
        const looksUnresolved = backfillResult === null || (bal && bal.total === 0 && !bal.planCreditsExpireAt && !userProfile.hasReceivedInitialFreeMinutes);
        if (!looksUnresolved) return;
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser, userProfile]);

  // Credit mutations update the signed-in user's Firestore profile. Listen for
  // those changes and then ask the backend for the authoritative spendable
  // balance, so AI-use charges appear without a manual refresh.
  useEffect(() => {
    if (!currentUser?.uid) return undefined;
    let lastSignature = null;
    const creditFields = [
      'planCredits', 'topUpCredits', 'planCreditsExpireAt', 'humanWorkAiCreditsUsed',
      'humanWorkAiCalls', 'askTypeMyworDzCreditsUsed', 'askTypeMyworDzQueries',
    ];
    return onSnapshot(doc(db, 'users', currentUser.uid), (snapshot) => {
      const profile = snapshot.exists() ? snapshot.data() : {};
      const signature = JSON.stringify(creditFields.map((field) => {
        const value = profile[field];
        return value && typeof value.toMillis === 'function' ? value.toMillis() : value ?? null;
      }));
      if (lastSignature === null) {
        lastSignature = signature;
        return;
      }
      if (signature !== lastSignature) {
        lastSignature = signature;
        refreshCredits();
      }
    }, (error) => {
      console.warn('Live credit updates could not be watched:', error);
    });
  }, [currentUser, refreshCredits]);

  // NEW: State to prevent duplicate payment verification
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);

  // --- Menu State & Functions (React-managed) ---
  const [openSubmenu, setOpenSubmenu] = useState(null); // Tracks which submenu is open

  const handleToggleSubmenu = useCallback((submenuId) => {
    setOpenSubmenu(prev => (prev === submenuId ? null : submenuId));
  }, []);

  const handleOpenPrivacyPolicy = useCallback(() => {
    // Navigate directly in React Router for authenticated users, or use window.open for static link
    navigate('/privacy-policy');
    setOpenSubmenu(null); // Close any open menu
  }, [navigate]);

  // handleOpenPricing for the menu item
  const handleOpenPricing = useCallback(() => {
    setCurrentView('pricing');
    setOpenSubmenu(null); // Close any open menu
  }, [setCurrentView]);

  // Paystack payment functions
  const initializePaystackPayment = useCallback(async (planName, countryCode) => {
    const email = currentUser?.email;
    if (!email) {
      showMessage('Please sign in first.', 'info');
      return;
    }
    try {
      // No amount is sent. The server holds the price list and looks the price
      // up itself, so a price cannot be edited on its way out of the browser.
      let actualCountryCode = countryCode;

      // REMOVED: The problematic if (planName === 'Monthly Plan' || planName === 'Yearly Plan') { actualCountryCode = 'OTHER_AFRICA'; } block
      // The backend is now smart enough to handle USD for Yearly Plans, and local currencies for Monthly/Weekly/Three-Day.
      
      const response = await fetch(`${RAILWAY_BACKEND_URL}/api/initialize-paystack-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email,
          amount: 0,
          plan_name: planName,
          user_id: currentUser.uid,
          country_code: actualCountryCode, // This will now pass the actual selectedRegion
          callback_url: `${window.location.origin}/?payment=success`,
          update_admin_revenue: true
        })
      });
      const data = await response.json();
      console.log('Backend payment initialization response:', data);
      
      if (response.ok && data.status) {
        showMessage('Redirecting to payment page...Please do not refresh.', 'info');
        window.location.href = data.authorization_url;
        return data;
      } else {
        throw new Error(data.message || 'Payment initialization failed');
      }
    } catch (error) {
      console.error('Paystack payment error:', error);
      showMessage('Payment initialization failed: ' + error.message, 'error');
    }
  }, [currentUser, showMessage]);

  const initializeKoraPayment = useCallback(async (planName, countryCode) => {
    const email = currentUser?.email;
    if (!email) {
      showMessage('Please sign in first.', 'info');
      return;
    }
    const response = await fetch(`${RAILWAY_BACKEND_URL}/api/initialize-kora-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        amount: 0,
        plan_name: planName,
        user_id: currentUser.uid,
        country_code: countryCode,
        callback_url: `${window.location.origin}/?kora=success`,
        update_admin_revenue: true,
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.status || !data.checkout_url) {
      throw new Error(data.detail || data.message || 'Kora checkout could not be started.');
    }
    showMessage('Opening secure Kora checkout...', 'info');
    window.location.href = data.checkout_url;
    return data;
  }, [currentUser, showMessage]);

  const handlePaddleEvent = useCallback((eventData) => {
    if (eventData?.name !== 'checkout.completed') return;
    showMessage('Payment received. Your account will update shortly.', 'success');
    window.setTimeout(() => {
      refreshUserProfile();
      refreshCredits();
    }, 2500);
  }, [showMessage, refreshUserProfile, refreshCredits]);

  const initializePaddlePayment = useCallback(async (itemId, countryCode) => {
    const email = currentUser?.email;
    if (!email) {
      showMessage('Please sign in first.', 'info');
      return;
    }
    try {
      const customMatch = String(itemId || '').match(/^topup-custom-(-?\d+)$/);
      let transactionId = '';
      let config = null;

      if (customMatch) {
        const credits = Number(customMatch[1]);
        if (!Number.isInteger(credits) || credits < 100) {
          throw new Error('Minimum allowed top up is 100 credits.');
        }
        const token = await currentUser.getIdToken();
        const response = await fetch(`${RAILWAY_BACKEND_URL}/paddle-custom-topup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ credits, country_code: countryCode || 'GLOBAL' }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'Paddle custom checkout could not be created.');
        transactionId = data.transaction_id || '';
        config = await fetch(PADDLE_CONFIG_URL).then(async (configResponse) => {
          const configData = await configResponse.json();
          if (!configResponse.ok) throw new Error(configData.detail || 'Paddle checkout is not ready yet.');
          return configData;
        });
      } else {
        const response = await fetch(PADDLE_CONFIG_URL);
        config = await response.json();
        if (!response.ok) throw new Error(config.detail || 'Paddle checkout is not ready yet.');
        if (!config.price_ids?.[itemId]) throw new Error('This item is not available for international checkout yet.');
      }

      if (!window.Paddle) throw new Error('Secure checkout is still loading. Please try again in a moment.');
      if (config.environment === 'sandbox' && window.Paddle.Environment?.set) {
        window.Paddle.Environment.set('sandbox');
      }
      if (!window.__tmPaddleInitialized) {
        window.Paddle.Initialize({ token: config.client_token, eventCallback: handlePaddleEvent });
        window.__tmPaddleInitialized = true;
      }

      showMessage('Opening secure checkout...', 'info');
      if (transactionId) {
        window.Paddle.Checkout.open({ transactionId });
      } else {
        window.Paddle.Checkout.open({
          items: [{ priceId: config.price_ids[itemId], quantity: 1 }],
          customData: {
            user_id: currentUser.uid,
            email,
            item_id: itemId,
            country_code: countryCode || 'GLOBAL',
          },
        });
      }
    } catch (error) {
      console.error('Paddle payment error:', error);
      showMessage('Checkout could not be opened: ' + error.message, 'error');
    }
  }, [currentUser, handlePaddleEvent, showMessage]);

  const initializePayment = useCallback(async (itemId, countryCode) => {
    const isAfrica = AFRICA_PAYMENT_COUNTRIES.has(countryCode);
    const isTopUp = String(itemId || '').startsWith('topup-');

    // Kora is the primary African checkout for both plans and credit top-ups.
    // Paystack stays available only as a quiet fallback if Kora cannot start.
    if (isAfrica && isTopUp) {
      try {
        return await initializeKoraPayment(itemId, countryCode);
      } catch (error) {
        console.warn('Kora top-up initialization failed; trying Paystack.', error);
        showMessage('Kora checkout was unavailable. Trying Paystack instead...', 'info');
        return initializePaystackPayment(itemId, countryCode);
      }
    }

    // African plans use Kora first, with Paystack as fallback.
    if (isAfrica) {
      try {
        return await initializeKoraPayment(itemId, countryCode);
      } catch (error) {
        console.warn('Kora plan initialization failed; trying Paystack.', error);
        showMessage('Kora checkout was unavailable. Trying Paystack instead...', 'info');
        return initializePaystackPayment(itemId, countryCode);
      }
    }

    // International payments are handled only by Paddle.
    return initializePaddlePayment(itemId, countryCode);
  }, [initializePaddlePayment, initializePaystackPayment, initializeKoraPayment, showMessage]);

  const cancelPendingTraineeAccount = useCallback(async () => {
    if (!currentUser) return;
    let authDeleted = false;
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch(`${RAILWAY_BACKEND_URL}/api/trainee/cancel-pending`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const payload = await response.json().catch(() => ({}));
      authDeleted = Boolean(payload.deleted?.auth);
    } catch (cleanupError) {
      console.warn('Failed trainee cleanup request:', cleanupError);
    }
    try { window.sessionStorage.removeItem('tmwd_trainee_checkout_started'); } catch (storageError) { /* ignore */ }
    if (authDeleted) await logout();
    else await refreshUserProfile();
  }, [currentUser, logout, refreshUserProfile]);

  // Handle payment success callback - MODIFIED to prevent infinite loop
  const handlePaystackCallback = useCallback(async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const reference = urlParams.get('reference');
    const paymentStatus = urlParams.get('payment');
    const koraReference = urlParams.get('reference');
    const koraState = urlParams.get('kora') || '';
    const isKoraCallback = koraState !== '';
    const isTraineeCallback = urlParams.get('trainee') === '1';

    // TraineeSignup owns the paid enrollment flow for new and existing users,
    // including the required M-Pesa details before Training Room access.
    if (isTraineeCallback) return;
    
    // Only proceed if there's a reference/success status AND we're not already verifying
    if ((reference || ['success', 'failed', 'cancelled'].includes(paymentStatus) || isKoraCallback) && !isVerifyingPayment) {
      setIsVerifyingPayment(true); // Set flag to true to prevent re-entry
      console.log('Checking payment callback:', { reference, paymentStatus });
      
      if (isKoraCallback && koraReference) {
        try {
          showMessage('Verifying Kora payment...', 'info');
          const response = await fetch(`${RAILWAY_BACKEND_URL}/api/verify-kora-payment`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reference: koraReference }) });
          const data = await response.json();
          if (!response.ok || data.status !== 'success') throw new Error(data.detail || 'Kora payment verification failed.');
          const bought = data.data?.plan || '';
          const isTraineePayment = Boolean(data.data?.training_room) || bought === 'trainee-training';
          await refreshUserProfile();
          if (!isTraineePayment) await refreshCredits();
          showMessage(
            isTraineePayment ? 'Payment successful. Your Training Room is ready.'
              : bought.startsWith('topup-') ? 'Payment successful. Your credits have been added.'
              : `Payment successful! ${bought} activated.`,
            'success'
          );
          setCurrentView(isTraineePayment ? 'trainee' : 'transcribe');
          try { window.sessionStorage.removeItem('tmwd_trainee_checkout_started'); } catch (storageError) { /* ignore */ }
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch (error) {
          if (isTraineeCallback) await cancelPendingTraineeAccount();
          console.error('Kora payment verification error:', error);
          clearMessage();
          showMessage('Kora payment verification failed: ' + error.message, 'error');
        } finally {
          // A failed callback must be consumed. Leaving the reference in the
          // URL makes the effect verify the same failed charge forever.
          window.history.replaceState({}, document.title, window.location.pathname);
          setIsVerifyingPayment(false);
        }
      } else if (reference) {
        try {
          showMessage('Verifying payment...', 'info');
          
          const response = await fetch(`${RAILWAY_BACKEND_URL}/api/verify-payment`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ 
              reference,
              update_admin_revenue: true
            }),
          });
          
          const data = await response.json();
          console.log('Payment verification result: ', data);
          
          if (response.ok && data.status === 'success') {
            const bought = data.data.plan || '';
            const isTopUp = bought.startsWith('topup-');
            const isTraineePayment = bought === 'trainee-training';

            // The server enrolls paid trainees directly. It must never be
            // treated as an AI subscription or credit purchase.
            if (!isTopUp && !isTraineePayment) {
              await updateUserPlan(currentUser.uid, bought, reference);
            }
            await refreshUserProfile();

            showMessage(
              isTraineePayment ? 'Payment successful. Your Training Room is ready.'
                : isTopUp ? 'Payment successful. Your credits have been added.'
                : `Payment successful! ${bought} activated.`,
              'success'
            );
            setCurrentView(isTraineePayment ? 'trainee' : 'transcribe');
            
            // Crucial: Clear URL parameters AFTER successful processing
            try { window.sessionStorage.removeItem('tmwd_trainee_checkout_started'); } catch (storageError) { /* ignore */ }
            window.history.replaceState({}, document.title, window.location.pathname);
          } else {
            if (isTraineeCallback) await cancelPendingTraineeAccount();
            clearMessage();
            showMessage('Payment verification failed: ' + (data.message || 'Unknown error'), 'error');
          }
        } catch (error) {
          if (isTraineeCallback) await cancelPendingTraineeAccount();
          console.error('Payment verification error:', error);
          clearMessage();
          showMessage('Payment verification failed: ' + error.message, 'error');
        } finally {
          // Consume failed callbacks as well as successful ones so the same
          // provider error cannot be replayed on every render.
          window.history.replaceState({}, document.title, window.location.pathname);
          setIsVerifyingPayment(false); // Reset flag regardless of outcome
        }
      } else if (paymentStatus === 'success') {
        showMessage('Payment completed! Please wait for verification...', 'info');
        window.history.replaceState({}, document.title, window.location.pathname);
        setIsVerifyingPayment(false);
      } else if (isTraineeCallback && (['failed', 'cancelled'].includes(paymentStatus) || ['failed', 'cancelled'].includes(koraState))) {
        await cancelPendingTraineeAccount();
        clearMessage();
        showMessage('Payment was not completed. No trainee account was created.', 'error');
        window.history.replaceState({}, document.title, window.location.pathname);
        setIsVerifyingPayment(false);
      }
    }
  }, [currentUser, showMessage, clearMessage, refreshUserProfile, refreshCredits, setCurrentView, isVerifyingPayment, cancelPendingTraineeAccount]);

  // useEffect to trigger payment callback handling
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const reference = urlParams.get('reference');
    const paymentStatus = urlParams.get('payment');
    
    // Call the callback if parameters are present. The callback itself will manage the `isVerifyingPayment` flag.
    if (reference || paymentStatus === 'success') {
      console.log('Payment callback detected in useEffect.');
      handlePaystackCallback();
    }
  }, [currentUser, handlePaystackCallback]);

  // Enhanced reset function with better job cancellation - ADDING LOGS
  const resetTranscriptionProcessUI = useCallback(() => { 
    console.log('DEBUG: resetTranscriptionProcessUI called. Stopping ongoing processes and resetting UI states.');
    
    isCancelledRef.current = true;
    
    setJobId(null);
    setStatus('idle');
    setTranscription('');
    setAudioDuration(0);
    uploadInFlightRef.current = false;
    setIsUploading(false);
    // Removed setUploadProgress(0);
    // Removed setTranscriptionProgress(0);
    setSpeakerLabelsEnabled(false);
    
    recordedAudioBlobRef.current = null;
    stopRecordingMonitor();
    
    if (abortControllerRef.current) {
      console.log('DEBUG: Aborting active fetch request.');
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (transcriptionIntervalRef.current) {
      console.log('DEBUG: Clearing transcription progress interval.');
      clearInterval(transcriptionIntervalRef.current);
      transcriptionIntervalRef.current = null;
    }

    if (statusCheckTimeoutRef.current) {
      console.log('DEBUG: Clearing status check timeout.');
      clearTimeout(statusCheckTimeoutRef.current);
      statusCheckTimeoutRef.current = null;
    }

    // Clear any stray intervals/timeouts
    const highestIntervalId = setInterval(() => {}, 0);
    for (let i = 1; i <= highestIntervalId; i++) {
      clearInterval(i);
      clearTimeout(i);
    }

    // Explicitly clear the file input element
    const fileInput = document.querySelector('input[type="file"]');
    if (fileInput) {
      fileInput.value = '';
      console.log('DEBUG: File input element cleared.');
    } else {
      console.log('DEBUG: File input element not found for clearing.');
    }
    
    setTimeout(() => {
      isCancelledRef.current = false;
      console.log('DEBUG: Reset complete, ready for new operations.');
    }, 500);
  }, [stopRecordingMonitor]);

  // Enhanced file selection with proper job cancellation - ADDING LOGS
  const handleFileSelect = useCallback(async (event) => {
    console.log('DEBUG: handleFileSelect called.');
    const file = event.target.files[0];
    
    if (!file) {
      console.log('DEBUG: No file selected. Exiting handleFileSelect.');
      return;
    }
    
    console.log('DEBUG: File selected:', file.name);
    // Always reset UI when a new file is selected, effectively deselecting options
    // This also stops any ongoing transcription.
    resetTranscriptionProcessUI(); 
    
    setSelectedFile(file);
    console.log('DEBUG: setSelectedFile called with:', file.name);
    
    if (file && (file.type.startsWith('audio/') || file.type.startsWith('video/'))) { 
      const audio = new Audio(); 
      audio.preload = 'metadata';
      audio.onloadedmetadata = async () => {
        // Only trust a real number. Files recorded in a browser carry no
        // length in their header, so the browser reports Infinity for them.
        // Storing that made the estimate Infinity, and since no balance is
        // ever greater than Infinity, every credit check failed and the app
        // told clients holding hundreds of credits that their free trial was
        // over. Zero here means "unknown", and the size-based estimate below
        // takes over.
        setAudioDuration(
          Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
        );
        URL.revokeObjectURL(audio.src);
        console.log(`DEBUG: Audio metadata loaded. Duration: ${audio.duration} seconds.`);
        
        try {
          const originalSize = file.size / (1024 * 1024);
          console.log(`DEBUG: ${Math.round(audio.duration/60)}-minute file loaded (${originalSize.toFixed(2)} MB) - ready for quick transcription.`);
        } catch (error) {
          console.error('DEBUG: Error getting file info in onloadedmetadata:', error);
          showMessage('Error getting file info: ' + error.message, 'error');
        }
      };
      audio.onerror = (e) => { // NEW: Add onerror handler for audio loading
        console.error('DEBUG: Audio element error during metadata loading:', e);
        resetTranscriptionProcessUI();
        setSelectedFile(null);
        showMessage(
          file.size === 0
            ? 'That file is empty, so there is nothing to transcribe. Please choose another file.'
            : 'That file could not be opened as audio. Please check it plays on your computer, then try again.',
          'error'
        );
      };
      const audioUrl = URL.createObjectURL(file);
      audio.src = audioUrl;
      console.log('DEBUG: Audio URL created and assigned:', audioUrl);
    } else {
      console.log('DEBUG: Selected file is not an audio/video type. No audio metadata loading.');
      resetTranscriptionProcessUI();
      setSelectedFile(null);
      showMessage('That is not an audio or video file. Please choose a recording to transcribe.', 'error');
    }
  }, [showMessage, resetTranscriptionProcessUI]);

  // A recording shorter than this is silence or a failed capture, never speech.
  // 2 KB is well under a second of Opus audio, so real recordings clear it easily.
  const MIN_AUDIO_BYTES = 2048;

  // Load an audio file's metadata to prove the browser can decode it and to
  // read its true duration. MediaRecorder webm files often report Infinity for
  // duration, which is a quirk rather than a fault, so that still counts as OK.
  const measureAudio = useCallback((file) => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      let settled = false;
      const finish = (ok, duration) => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve({ ok, duration: Number.isFinite(duration) && duration > 0 ? duration : 0 });
      };
      audio.preload = 'metadata';

      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          finish(true, audio.duration);
          return;
        }
        // A file recorded in the browser has no length written into its
        // header, so the browser reports Infinity. Asking it to seek far past
        // the end forces it to read to the end and work the real length out.
        // Once it knows, we put the playhead back at the start.
        const onKnown = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            audio.removeEventListener('durationchange', onKnown);
            try { audio.currentTime = 0; } catch (e) { /* nothing to undo */ }
            finish(true, audio.duration);
          }
        };
        audio.addEventListener('durationchange', onKnown);
        try {
          audio.currentTime = 1e101;
        } catch (e) {
          finish(true, 0);
        }
      };

      audio.onerror = () => finish(false, 0);
      // Never let a stuck decode hang the button forever.
      setTimeout(() => finish(true, 0), 6000);
      audio.src = url;
    });
  }, []);

  // Enhanced recording function with proper job cancellation
  const beginRecording = useCallback(async () => {
    console.log('DEBUG: beginRecording called.');
    // Always reset UI when starting a new recording, effectively deselecting options
    // This also stops any ongoing transcription.
    resetTranscriptionProcessUI();
    setAdminRecordedAudio(null);
    setSelectedFile(null); // Clear any previously selected file
    setRecMarks([]);
    setManualPaused(false);
    setConfirmDiscard(false);
    setBackupFound(false);
    recordingBackup.clearBackup();
    
    const fileInput = document.querySelector('input[type="file"]');
    if (fileInput) {
      fileInput.value = ''; // Clear file input
      console.log('DEBUG: File input element cleared before recording.'); // NEW LOG
    }
    
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        // Automatic gain control is off on purpose: it keeps boosting the
        // microphone, which is what produced the cranked-up, distorted takes.
        // The sample rate is left to the device so the browser never has to
        // resample the voice before encoding it.
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false
        } 
      });
      console.log('DEBUG: Microphone stream obtained.'); // NEW LOG
      let recordedStream = stream;

      // Monitor the microphone without changing the recorded stream. The waveform
      // is always shown while recording; auto-pause is deliberately opt-in.
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        const audioContext = new AudioContextClass();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        // A limiter on the recorded path catches sudden loud peaks (a cough,
        // someone leaning on the microphone) before they clip and distort.
        try {
          if (typeof audioContext.resume === 'function' && audioContext.state === 'suspended') audioContext.resume().catch(() => {});
          const limiter = audioContext.createDynamicsCompressor();
          limiter.threshold.value = -4;
          limiter.knee.value = 0;
          limiter.ratio.value = 20;
          limiter.attack.value = 0.002;
          limiter.release.value = 0.12;
          const destination = audioContext.createMediaStreamDestination();
          source.connect(limiter);
          limiter.connect(destination);
          if (destination.stream && destination.stream.getAudioTracks().length > 0) {
            recordedStream = destination.stream;
          }
        } catch (limiterError) {
          console.warn('DEBUG: Peak limiter unavailable, recording the plain microphone signal.', limiterError);
        }
        recordingAudioContextRef.current = audioContext;
        recordingSourceRef.current = source;
        recordingAnalyserRef.current = analyser;
        recordingPausedRef.current = false;
        silenceStartedAtRef.current = null;
        speechStartedAtRef.current = null;
        const samples = new Uint8Array(analyser.fftSize);
        const SILENCE_THRESHOLD = 0.035;
        const SPEECH_THRESHOLD = 0.055;
        const SILENCE_HOLD_MS = 2500;
        const RESUME_HOLD_MS = 350;

        const monitorAudio = () => {
          if (!recordingAnalyserRef.current) return;
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i += 1) {
            const normalized = (samples[i] - 128) / 128;
            sum += normalized * normalized;
          }
          const rms = Math.min(1, Math.sqrt(sum / samples.length) * 4);
          const now = performance.now();
          const isSpeech = rms >= (recordingPausedRef.current ? SPEECH_THRESHOLD : SILENCE_THRESHOLD);
          setAudioLevel(rms);
          setAudioDetected(isSpeech);

          if (isSpeech) {
            silenceStartedAtRef.current = null;
            if (recordingPausedRef.current && autoPauseEnabledRef.current) {
              if (!speechStartedAtRef.current) speechStartedAtRef.current = now;
              if (now - speechStartedAtRef.current >= RESUME_HOLD_MS && mediaRecorderRef.current?.state === 'paused') {
                mediaRecorderRef.current.resume();
                recordingPausedRef.current = false;
                speechStartedAtRef.current = null;
                setSilencePaused(false);
              }
            } else {
              speechStartedAtRef.current = null;
            }
          } else {
            speechStartedAtRef.current = null;
            if (autoPauseEnabledRef.current && mediaRecorderRef.current?.state === 'recording') {
              if (!silenceStartedAtRef.current) silenceStartedAtRef.current = now;
              if (now - silenceStartedAtRef.current >= SILENCE_HOLD_MS) {
                mediaRecorderRef.current.pause();
                recordingPausedRef.current = true;
                silenceStartedAtRef.current = null;
                setSilencePaused(true);
              }
            } else if (!autoPauseEnabledRef.current) {
              silenceStartedAtRef.current = null;
            }
          }

          recordingAnimationFrameRef.current = requestAnimationFrame(monitorAudio);
        };
        monitorAudio();
      }
      
      // Browsers cannot record MP3. What they can record is Opus inside a
      // WebM file, and on Apple devices AAC inside an MP4 file. For a single
      // voice, Opus at 48 kbps is clean and still a small fraction of the
      // size of the old recordings. AAC needs more room to sound the same, so it gets 64.
      // The old list ended in audio/wav, which no browser can record at all.
      const RECORDING_FORMATS = [
        { mimeType: 'audio/webm;codecs=opus', bits: 48000,  extension: 'webm' },
        { mimeType: 'audio/ogg;codecs=opus',  bits: 48000,  extension: 'ogg'  },
        { mimeType: 'audio/mp4;codecs=mp4a.40.2', bits: 64000, extension: 'm4a' },
        { mimeType: 'audio/mp4',              bits: 64000,  extension: 'm4a' },
        { mimeType: 'audio/webm',             bits: 48000,  extension: 'webm' },
      ];
      const chosen =
        RECORDING_FORMATS.find((f) =>
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(f.mimeType)
        ) || null;

      const mimeType = chosen ? chosen.mimeType : '';
      recordingExtensionRef.current = chosen ? chosen.extension : 'webm';

      const quality = recQualityRef.current;
      const bits = chosen
        ? (quality === 'high' ? 128000 : quality === 'standard' ? Math.max(64000, chosen.bits) : chosen.bits)
        : 0;
      mediaRecorderRef.current = chosen
        ? new MediaRecorder(recordedStream, { mimeType, audioBitsPerSecond: bits })
        : new MediaRecorder(recordedStream);
      const chunks = [];
      recordingBackup.saveMeta({ type: mimeType || 'audio/webm', ext: recordingExtensionRef.current || 'webm' });

      mediaRecorderRef.current.ondataavailable = (event) => {
        chunks.push(event.data);
        if (event.data && event.data.size) recordingBackup.saveChunk(chunks.length, event.data);
        console.log('DEBUG: Data available from MediaRecorder. Chunk size:', event.data.size); // NEW LOG
      };

      mediaRecorderRef.current.onstop = async () => {
        console.log('DEBUG: MediaRecorder stopped. Processing recorded audio.');
        stopRecordingMonitor();
        const originalBlob = new Blob(chunks, { type: mimeType });
        stream.getTracks().forEach(track => track.stop());

        if (recordedAudioBlobRef.current) {
          recordedAudioBlobRef.current = null;
        }

        // An empty or near-empty blob means the microphone captured nothing.
        // Catch it here and say so plainly, rather than uploading silence and
        // letting the transcription service return an error nobody can act on.
        if (!originalBlob || originalBlob.size < MIN_AUDIO_BYTES) {
          console.warn('DEBUG: Recording produced no usable audio. Bytes:', originalBlob ? originalBlob.size : 0);
          setSelectedFile(null);
          setAudioDuration(0);
          showMessage(
            'That recording came through empty, so there was nothing to transcribe. ' +
            'Check that your microphone is connected and not in use by another program, ' +
            'then record again.',
            'error'
          );
          return;
        }

        recordedAudioBlobRef.current = originalBlob;

        const extension = recordingExtensionRef.current || 'webm';
        const file = new File([originalBlob], `recording-${Date.now()}.${extension}`, { type: mimeType });

        // Confirm the browser can actually decode what we just recorded, and
        // read the true length so we stop guessing the duration from file size.
        const measured = await measureAudio(file);
        if (!measured.ok) {
          console.warn('DEBUG: Recording could not be decoded.');
          setSelectedFile(null);
          setAudioDuration(0);
          showMessage(
            'That recording could not be read back, so it has not been sent. ' +
            'Please record again.',
            'error'
          );
          return;
        }

        if (measured.duration > 0) {
          setAudioDuration(measured.duration);
        }
        if (isHumanJobAdminEmail(currentUser?.email)) setAdminRecordedAudio({ uid: currentUser.uid, file });
        setSelectedFile(file);
        setTakeSaved(false);
        setManualPaused(false);
        setRecPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(originalBlob); });
        // Ask what to do with the take rather than silently leaving it sitting
        // there. Clients were clicking Stop and then hunting for Transcribe.
        setRecordingChoice(true);
        console.log('DEBUG: Recording ready.', file.name, originalBlob.size, 'bytes,', measured.duration, 'seconds');
      };

      mediaRecorderRef.current.start(1000);
      setIsRecording(true);
      setRecordingTime(0);
      setAudioLevel(0);
      setAudioDetected(false);
      setSilencePaused(false);
      console.log('DEBUG: MediaRecorder started. isRecording set to true.'); // NEW LOG

      recordingIntervalRef.current = setInterval(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          setRecordingTime(prev => prev + 1);
        }
      }, 1000);
    } catch (error) {
      console.error('DEBUG: Could not access microphone:', error); // NEW LOG
      showMessage('Could not access microphone: ' + error.message, 'error');
    }
  }, [resetTranscriptionProcessUI, showMessage, measureAudio, stopRecordingMonitor, currentUser]);

  // Point K. Starting a new recording throws away the last one, and clients
  // were losing work that way. If there is a take in hand that has not been
  // saved or transcribed, ask first.
  const startRecording = useCallback(() => {
    if (recordedAudioBlobRef.current && !takeSaved) {
      setConfirmReRecord(true);
      return;
    }
    beginRecording();
  }, [beginRecording, takeSaved]);

  const togglePauseRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || !isRecording) return;
    if (recorder.state === 'recording') {
      recorder.pause();
      setManualPaused(true);
    } else if (recorder.state === 'paused') {
      recorder.resume();
      recordingPausedRef.current = false;
      setSilencePaused(false);
      setManualPaused(false);
    }
  }, [isRecording]);

  const markMoment = useCallback(() => {
    setRecMarks((marks) => [...marks, formatTime(recordingTime)]);
  }, [recordingTime]);

  // Takes a finished recording that did not come from this session (a
  // recovered one, or one sent over from the free recorder tool) and puts it
  // where a fresh recording would be.
  const adoptTake = useCallback(async (blob, name, type) => {
    const file = new File([blob], name, { type });
    const measured = await measureAudio(file);
    if (!measured.ok) {
      showMessage('That recording could not be read back. Please record again.', 'error');
      return false;
    }
    recordedAudioBlobRef.current = blob;
    recordingExtensionRef.current = (name.split('.').pop() || 'webm');
    if (measured.duration > 0) setAudioDuration(measured.duration);
    setSelectedFile(file);
    if (isHumanJobAdminEmail(currentUser?.email)) setAdminRecordedAudio({ uid: currentUser.uid, file });
    setTakeSaved(false);
    setRecPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob); });
    setRecordingChoice(true);
    return true;
  }, [measureAudio, showMessage, currentUser]);

  const recoverBackup = useCallback(async () => {
    const found = await recordingBackup.loadBackup();
    setBackupFound(false);
    if (!found) return;
    await adoptTake(found.blob, `recovered-${Date.now()}.${found.ext}`, found.type);
  }, [adoptTake]);

  const discardTake = useCallback(() => {
    setRecordingChoice(false);
    resetTranscriptionProcessUI();
    setSelectedFile(null);
    recordedAudioBlobRef.current = null;
    setAdminRecordedAudio(null);
    setTakeSaved(false);
    setConfirmDiscard(false);
    setRecMarks([]);
    setRecPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return ''; });
    recordingBackup.clearBackup();
  }, [resetTranscriptionProcessUI]);

  // The backup is only worth keeping until the take is saved or transcribed.
  useEffect(() => { if (takeSaved) recordingBackup.clearBackup(); }, [takeSaved]);
  useEffect(() => { if (transcription && recordedAudioBlobRef.current) recordingBackup.clearBackup(); }, [transcription]);

  // A recording that never got saved because the page closed or crashed.
  useEffect(() => {
    if (!currentUser) return;
    recordingBackup.hasBackup().then((found) => { if (found && !recordedAudioBlobRef.current) setBackupFound(true); });
  }, [currentUser]);

  // A recording sent over from the free recorder tool on the website.
  useEffect(() => {
    if (!currentUser || handoffCheckedRef.current) return;
    handoffCheckedRef.current = true;
    (async () => {
      const rec = await recordingBackup.takeHandoff();
      if (!rec) return;
      try {
        if (window.location.search.includes('from=recorder')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
      } catch (e) { /* the address bar is cosmetic */ }
      if (Date.now() - (rec.at || 0) > 24 * 60 * 60 * 1000) return;
      setCurrentView('transcribe');
      const ok = await adoptTake(rec.blob, rec.name || `recording-${Date.now()}.webm`, rec.type || rec.blob.type || 'audio/webm');
      if (ok) {
        if (Array.isArray(rec.marks)) setRecMarks(rec.marks);
        showMessage('Your recording from the recorder is ready below.', 'success');
      }
    })();
  }, [currentUser, adoptTake, showMessage]);

  // TypeScribe hands over the audio it has loaded or just recorded. The panel
  // keeps it until the person is signed in, then loads it exactly as if they had
  // chosen the file themselves.
  const [scribeAudio, setScribeAudio] = useState(null);
  const [scribeLoading, setScribeLoading] = useState(false);
  const scribeDoneRef = useRef(0);
  useEffect(() => {
    const wv = window.chrome && window.chrome.webview;
    if (!wv) return undefined;
    const onMsg = (e) => {
      const d = e && e.data;
      if (d && d.type === 'typescribe-audio' && d.url) setScribeAudio({ url: d.url, name: d.name || 'TypeMyworDz App audio.mp3', at: Date.now() });
    };
    wv.addEventListener('message', onMsg);
    wv.postMessage('typescribe-ready');
    return () => wv.removeEventListener('message', onMsg);
  }, []);
  // Tell TypeScribe whether someone is signed in, so its panel button can say the right thing.
  useEffect(() => {
    const wv = window.chrome && window.chrome.webview;
    if (!wv || authLoading) return;
    wv.postMessage(currentUser ? 'typescribe-signed-in' : 'typescribe-signed-out');
  }, [currentUser, authLoading]);
  // Put the audio from TypeScribe into the file slot, exactly as if the person
  // had chosen it. This never starts a transcription or spends a credit.
  const loadScribeAudio = useCallback(async (audio) => {
    if (!audio) return;
    setScribeLoading(true);
    try {
      const res = await fetch(audio.url);
      if (!res.ok) throw new Error('fetch failed');
      const blob = await res.blob();
      const ext = (audio.name.split('.').pop() || 'mp3').toLowerCase();
      const file = new File([blob], audio.name, { type: SCRIBE_MIME[ext] || blob.type || 'audio/mpeg' });
      setCurrentView('transcribe');
      await handleFileSelect({ target: { files: [file] } });
      showMessage('Your audio from TypeMyworDz App is ready. Choose your options below to transcribe it.', 'success');
    } catch (err) {
      console.warn('TypeScribe hand-off failed', err);
      showMessage('TypeMyworDz App could not pass this audio over. Use "Choose file" to pick it instead.', 'error');
    } finally {
      setScribeLoading(false);
    }
  }, [handleFileSelect, showMessage]);
  const askScribeForAudio = useCallback(() => {
    const wv = window.chrome && window.chrome.webview;
    if (wv) wv.postMessage('typescribe-request-audio');
  }, []);
  const scribeWantRef = useRef(false);
  const scribeWantTimerRef = useRef(null);
  const [scribeNote, setScribeNote] = useState('');
  // The button is always available. It throws away whatever is on screen and
  // brings in the audio TypeScribe has loaded right now.
  const useTypeScribeAudio = useCallback(() => {
    scribeWantRef.current = true;
    setScribeNote('Asking TypeMyworDz App\u2026');
    askScribeForAudio();
    clearTimeout(scribeWantTimerRef.current);
    scribeWantTimerRef.current = setTimeout(() => {
      if (scribeWantRef.current) {
        scribeWantRef.current = false;
        setScribeNote('Nothing is loaded in TypeMyworDz App yet. Record or open an audio file there first.');
      }
    }, 6000);
  }, [askScribeForAudio]);
  useEffect(() => {
    if (!scribeAudio || !currentUser || scribeDoneRef.current === scribeAudio.at) return;
    scribeDoneRef.current = scribeAudio.at;
    if (scribeWantRef.current) {
      // The person asked for it: start fresh, then load it.
      scribeWantRef.current = false;
      clearTimeout(scribeWantTimerRef.current);
      setScribeNote('');
      resetTranscriptionProcessUI();
      setSelectedFile(null);
      setCurrentView('transcribe');
      loadScribeAudio(scribeAudio);
      return;
    }
    // Audio pushed by TypeScribe on its own never replaces a transcript.
    if (transcription) return;
    loadScribeAudio(scribeAudio);
  }, [scribeAudio, currentUser, transcription, loadScribeAudio, resetTranscriptionProcessUI]);

  // Recorder shortcuts work only while the recorder view is open and this
  // browser tab is active. A normal web page cannot capture keys in the
  // background or when another tab/app has focus.
  const chooseFile = useCallback(() => {
    const input = document.querySelector('input.tm-file');
    if (input) input.click();
  }, []);

  const stopRecording = useCallback(() => {
    console.log('DEBUG: stopRecording called.'); // NEW LOG
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingIntervalRef.current);
      console.log('DEBUG: MediaRecorder stopped, isRecording set to false, interval cleared.'); // NEW LOG
    }
  }, [isRecording]);
  useEffect(() => {
    const inTextField = (el) =>
      !!el && (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
        el.isContentEditable ||
        Boolean(el.closest?.('[contenteditable="true"], [role="textbox"]'))
      );

    const onKey = (e) => {
      if (currentView !== 'transcribe' || document.visibilityState === 'hidden' || inTextField(e.target)) return;
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) return;

      if (
        !e.repeat && e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey &&
        (e.key || '').toLowerCase() === 'o'
      ) {
        e.preventDefault();
        chooseFile();
        return;
      }

      const shortcut = readRecorderShortcut(currentUser?.uid);
      if (!matchesRecorderShortcut(e, shortcut)) return;

      // Keep Ctrl+R from reloading the browser while preserving the app's
      // existing default. User-selected single keys are also page-scoped.
      e.preventDefault();
      if (isRecording) stopRecording();
      else startRecording();
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentView, currentUser?.uid, isRecording, startRecording, stopRecording, chooseFile]);

  const handleCancelUpload = useCallback(async () => {
    console.log('DEBUG: FORCE CANCEL - Stopping everything immediately');
    
    isCancelledRef.current = true;
    
    setJobId(null);
    setStatus('idle');
    setTranscription('');
    setAudioDuration(0);
    uploadInFlightRef.current = false;
    setIsUploading(false);
    // Removed setUploadProgress(0);
    // Removed setTranscriptionProgress(0);
    setSpeakerLabelsEnabled(false);
    setSelectedFile(null);
    recordedAudioBlobRef.current = null;
    
    if (abortControllerRef.current) {
      console.log('DEBUG: Aborting active fetch request.');
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = null;

    if (transcriptionIntervalRef.current) {
      console.log('DEBUG: Clearing transcription progress interval.');
      clearInterval(transcriptionIntervalRef.current);
      transcriptionIntervalRef.current = null;
    }

    if (statusCheckTimeoutRef.current) {
      console.log('DEBUG: Clearing status check timeout.');
      clearTimeout(statusCheckTimeoutRef.current);
      statusCheckTimeoutRef.current = null;
    }

    // Clear any stray intervals/timeouts
    const highestIntervalId = setInterval(() => {}, 0);
    for (let i = 1; i <= highestIntervalId; i++) {
      clearInterval(i);
      clearTimeout(i);
    }
    
    // Try to cancel job on Railway backend
    if (jobId) { 
      try {
        console.log(`DEBUG: Attempting to cancel job ${jobId} on Railway backend.`);
        await fetch(`${RAILWAY_BACKEND_URL}/cancel/${jobId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        console.log('DEBUG: Previous job cancelled successfully on Railway.');
      } catch (error) {
        console.log('DEBUG: Failed to cancel previous job on Railway, but continuing with force cancel:', error);
      }
    }
    
    showMessage("Transcription cancelled! Reloading page...",'warning');
    
    setTimeout(() => {
      window.location.reload();
    }, 1500);
    
    console.log('DEBUG: Force cancellation complete. Page refresh initiated.');
  }, [jobId, showMessage]);
// Find this function in your App.js file:
const handleTranscriptionComplete = useCallback(async (transcriptionText, completedJobId, segments = null) => {
  try {
    // FIX: Ensure selectedFile is not null before accessing its properties
    const knownDuration = Number.isFinite(audioDuration) && audioDuration > 0 ? audioDuration : 0;
    const estimatedDuration = knownDuration || (selectedFile ? Math.max(60, selectedFile.size / 100000) : 0);
    
    console.log('DIAGNOSTIC: Before updateUserUsage - userProfile.totalMinutesUsed:', userProfile?.totalMinutesUsed);
    console.log('DIAGNOSTIC: Estimated duration for this transcription: ', estimatedDuration);
    
    // Skip usage tracking for paid plans
    if (userProfile && userProfile.plan && userProfile.plan !== 'free') {
        console.log('DIAGNOSTIC: User has paid plan, skipping usage tracking');
    } else {
        // Only update usage for free users
        await updateUserUsage(currentUser.uid, estimatedDuration);
        console.log('DIAGNOSTIC: Usage updated for free user');
    }
    
    console.log('DEBUG: Attempting to save transcription...');
    console.log('DEBUG: saveTranscription arguments:');
    console.log('DEBUG:   currentUser.uid:', currentUser.uid);
    // FIX: Ensure selectedFile is not null before accessing its properties
    console.log('DEBUG:   selectedFile.name (or recorded audio name):', selectedFile ? selectedFile.name : `Recording-${Date.now()}.wav`);
    console.log('DEBUG:   transcriptionText (first 100 chars):', transcriptionText.substring(0, 100) + '...');
    console.log('DEBUG:   estimatedDuration:', estimatedDuration);
    console.log('DEBUG:   jobId (passed to saveTranscription):', completedJobId);
    // NEW: Log currentUser.uid explicitly
    console.log('DEBUG:   currentUser.uid (for userId field):', currentUser.uid); 
    
    // NEW DIAGNOSTIC STEP: Attempt to read user profile directly from Firestore
    // This uses the 'db' object from firebase.js and currentUser.uid
    try {
      if (currentUser && currentUser.uid) {
        const userDocRef = doc(db, 'users', currentUser.uid); 
        const userDocSnap = await getDoc(userDocRef);
        if (userDocSnap.exists()) {
          console.log('DIAGNOSTIC: Successfully read user profile from Firestore (direct check):', userDocSnap.data());
        } else {
          console.error('DIAGNOSTIC: User profile NOT FOUND in Firestore for UID (direct check):', currentUser.uid);
        }
      } else {
        console.error('DIAGNOSTIC: currentUser or currentUser.uid is NULL during direct Firestore read attempt.');
      }
    } catch (readError) {
      console.error('DIAGNOSTIC: Error reading user profile directly from Firestore (direct check):', readError);
    }
    // END NEW DIAGNOSTIC STEP
    
    // Call Railway backend to save the transcription
    // UPDATED: Added currentUser.uid as the userId parameter
    await saveTranscription(
      currentUser.uid, 
      selectedFile ? selectedFile.name : `Recording-${Date.now()}.wav`, 
      transcriptionText, 
      estimatedDuration, 
      completedJobId,
      currentUser.uid, // Pass the userId here!
      segments, // Per-line timings, when the service returned them
      userProfile?.plan || 'free' // decides how long the file is kept
    );
    console.log('DEBUG: saveTranscription call completed.');
    
    await refreshUserProfile();
    console.log('DIAGNOSTIC: After refreshUserProfile - userProfile.totalMinutesUsed:', userProfile?.totalMinutesUsed);

    // Success message with favicon and brand name
    showMessage('TypeMyworDz, Done!', 'success', 1600, { variant: 'flash' });
    
    // Save the latest transcription for the AI Assistant
    setLatestTranscription(transcriptionText);

  } catch (error) {
    console.error('Error updating usage or saving transcription:', error);
    showMessage('Failed to save transcription or update usage.', 'error');
  } finally {
    // No changes here, as processingMessage state was removed
  }
}, [audioDuration, selectedFile, currentUser, refreshUserProfile, showMessage, userProfile, setLatestTranscription]); // Removed recordedAudioBlobRef from dependencies

  // Removed handlePaymentSuccess as it was unused.

  const checkJobStatus = useCallback(async (jobIdToPass, transcriptionInterval) => {
    if (isCancelledRef.current) {
      console.log('DEBUG: Status check aborted - job was cancelled');
      clearInterval(transcriptionInterval);
      return;
    }
    
    let timeoutId;
    
    try {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      
      timeoutId = setTimeout(() => {
        console.log('DEBUG: Status check timeout - aborting');
        controller.abort();
      }, 10000); 
      
      const statusUrl = `${RAILWAY_BACKEND_URL}/status/${jobIdToPass}`;
      
      const response = await fetch(statusUrl, {
        signal: controller.signal 
      });
      
      clearTimeout(timeoutId);
      
      if (isCancelledRef.current) {
        console.log('DEBUG: Job cancelled during fetch - stopping immediately');
        clearInterval(transcriptionInterval);
        return;
      }
      
      const result = await response.json();
      
      if (isCancelledRef.current) {
        console.log('DEBUG: Job cancelled after response - stopping immediately');
        clearInterval(transcriptionInterval);
        return;
      }
      
      if (response.ok && result.status === 'completed') {
        if (isCancelledRef.current) {
          console.log('DEBUG: Job cancelled - ignoring completion');
          clearInterval(transcriptionInterval);
          return;
        }
        
        setTranscription(result.transcription);
        const jobSegments = Array.isArray(result.segments) && result.segments.length > 0
          ? result.segments
          : null;
        setTranscriptSegments(jobSegments);
        clearInterval(transcriptionInterval); 
        // Removed setTranscriptionProgress as it was unused
        setStatus('completed'); 
        
        await handleTranscriptionComplete(result.transcription, jobIdToPass, jobSegments);
        uploadInFlightRef.current = false;
        setIsUploading(false); 
        
      } else if (response.ok && result.status === 'failed') {
        if (!isCancelledRef.current) {
          // The service returns terse internal text. Translate the common case
          // into something the person sitting in front of the screen can act on.
          const raw = String(result.error || '');
          // Only blame the audio when the audio is actually what failed. This
          // used to match "multiple attempts" too, which is the generic message
          // the server gives when something broke on our side. The result was
          // that a routing fault of ours told the client their recording was
          // silent or damaged, and sent them off checking a file that was
          // perfectly fine. Never claim a cause we have not established.
          const friendly = /no speech|silent|too short|inaudible/i.test(raw)
            ? 'We could not get any speech out of that audio. This usually means the recording ' +
              'is silent, extremely quiet, or the file is damaged. Try playing it back first, ' +
              'then upload it again.'
            : 'That transcription did not finish, and it was not your file. Something ' +
              'went wrong on our side. Please try again, and if it keeps happening write ' +
              'to info@typemywordz.ai and we will look into it.';
          showMessage(friendly, 'error');
          clearInterval(transcriptionInterval); 
          // Removed setTranscriptionProgress as it was unused
          setStatus('failed'); 
          uploadInFlightRef.current = false;
          setIsUploading(false);
          resetTranscriptionProcessUI();
        }
        
      } else if (response.ok && (result.status === 'cancelled' || result.status === 'canceled')) {
        console.log('DEBUG: Backend confirmed job cancellation');
        clearInterval(transcriptionInterval);
        // Removed setTranscriptionProgress as it was unused
        setStatus('idle');
        uploadInFlightRef.current = false;
        setIsUploading(false);
        showMessage('Transcription was cancelled. Please start a new one.','warning');
        resetTranscriptionProcessUI();
        
      } else {
        if (result.status === 'processing' && !isCancelledRef.current) {
          console.log('DEBUG: Job still processing - will check again');
          statusCheckTimeoutRef.current = setTimeout(() => {
            if (!isCancelledRef.current) {
              checkJobStatus(jobIdToPass, transcriptionInterval); 
            } else {
              console.log('DEBUG: Recursive call cancelled');
              clearInterval(transcriptionInterval);
              showMessage('Transcription process interrupted. Please start a new one.','warning');
              resetTranscriptionProcessUI();
            }
          }, 2000);
        } else if (isCancelledRef.current) {
          console.log('DEBUG: Job cancelled - stopping status checks');
          clearInterval(transcriptionInterval);
          showMessage('Transcription process interrupted. Please start a new one.','warning');
          resetTranscriptionProcessUI();
        } else {
          const errorDetail = result.detail || `Unexpected status: ${result.status}`;
          showMessage('Status check failed: ' + errorDetail + '. Please try again.', 'error');
          clearInterval(transcriptionInterval); 
          // Removed setTranscriptionProgress as it was unused
          setStatus('failed'); 
          uploadInFlightRef.current = false;
          setIsUploading(false); 
          resetTranscriptionProcessUI();
        }
      }
      
    } catch (error) {
      clearTimeout(timeoutId);
      
      if (error.name === 'AbortError' || isCancelledRef.current) {
        console.log('DEBUG: Request aborted or job cancelled');
        clearInterval(transcriptionInterval);
        if (!isCancelledRef.current) {
          uploadInFlightRef.current = false;
          setIsUploading(false);
        }
        showMessage('Transcription process interrupted. Please start a new one.','warning');
        resetTranscriptionProcessUI();
        return;
      } else if (!isCancelledRef.current) {
        console.error('DEBUG: Status check error:', error);
        clearInterval(transcriptionInterval); 
        // Removed setTranscriptionProgress as it was unused
        setStatus('failed'); 
        uploadInFlightRef.current = false;
        setIsUploading(false); 
        showMessage('Status check failed: ' + error.message + '. Please try again.', 'error');
        resetTranscriptionProcessUI();
      }
    } finally {
      abortControllerRef.current = null;
    }
  }, [handleTranscriptionComplete, showMessage, resetTranscriptionProcessUI]); // Removed RAILWAY_BACKEND_URL from dependencies
  // handleUpload with new backend logic for model selection
  const handleUpload = useCallback(async () => {
    // A double click, or a click while the first request is still in flight,
    // used to be able to start two jobs for the same recording. That is how
    // duplicate entries appear in Dashboard.
    if (uploadInFlightRef.current) {
      console.log('DEBUG: handleUpload ignored, a transcription is already starting.');
      return;
    }
    if (!selectedFile) {
      showMessage('Please select a file first', 'warning');
      console.log('DEBUG: No file selected for upload..');
      return;
    }

    if (userProfile === undefined) {
      showMessage('Loading user profile... Please wait.', 'info');
      console.log('DEBUG: User profile still loading or not available.');
      return;
    }

    if (selectedFile.size < MIN_AUDIO_BYTES) {
      showMessage(
        'That file is empty, so there is nothing to transcribe. Please choose or record another file.',
        'error'
      );
      resetTranscriptionProcessUI();
      return;
    }

    // Never let a non-finite length through. It used to reach the credit
    // check as Infinity and block the job.
    const knownUploadDuration =
      Number.isFinite(audioDuration) && audioDuration > 0 ? audioDuration : 0;
    const estimatedDuration = knownUploadDuration || Math.max(60, selectedFile.size / 100000);
    console.log('DEBUG: Estimated duration for upload:', estimatedDuration);

    setPlanBlock(null);
    const transcribeCheck = await canUserTranscribe(currentUser.uid, estimatedDuration, currentUser.email, creditBalance);
    console.log('DEBUG: canUserTranscribe check result:', transcribeCheck);
    
    // The server has the final say on what this account can spend. Asking
    // before the upload starts means nobody waits for a transcript they were
    // never going to be given.
    if (transcribeCheck.canTranscribe && transcribeCheck.reason !== 'admin' && transcribeCheck.reason !== 'complimentary') {
      const quote = await fetchCreditQuote(currentUser.uid, currentUser.email, estimatedDuration);
      if (quote && !quote.exempt && !quote.affordable) {
        const need = quote.cost;
        // Nothing is ever frozen now, so that branch is gone. Either they
        // have enough to spend or they do not, and both roads out are offered.
        const message = quote.spendable > 0
          ? `This recording needs ${describeCredits(need)} and you have ${describeCredits(quote.spendable)} left. You can top up without changing plan.`
          : `This recording needs ${describeCredits(need)}. Choose a plan, or buy credits on their own.`;
        setPlanBlock(message);
        uploadInFlightRef.current = false;
        setIsUploading(false);
        setStatus('idle');
        await refreshCredits();
        return;
      }
    }

    if (!transcribeCheck.canTranscribe) {
      if (transcribeCheck.redirectToPricing) {
        // The client stays exactly where they are and keeps the file they chose.
        // Being thrown onto the pricing page mid-task, two seconds after a
        // warning they may not have finished reading, is not a good experience.
        let userMessage = 'You need a plan to transcribe this.';
        if (transcribeCheck.reason === 'exceeds_free_limit') {
          userMessage = `This recording is about ${transcribeCheck.requiredMinutes} minutes long, which is more than you have left.`;
        } else if (transcribeCheck.reason === 'free_trial_exhausted') {
          userMessage = 'You have used the free credits that came with your account.';
        } else if (transcribeCheck.reason === 'plan_expired') {
          userMessage = 'Your plan has expired.';
        } else if (transcribeCheck.reason === 'plan_allowance_exhausted') {
          const hrs = Math.round((transcribeCheck.allowanceMinutes || 0) / 6) / 10;
          userMessage = transcribeCheck.remainingMinutes > 0
            ? `This audio is about ${transcribeCheck.requiredMinutes} minutes and you have ${transcribeCheck.remainingMinutes} minutes left on your plan. You can add more minutes without changing plan.`
            : `You have used all ${hrs} hours included with your plan. You can add more minutes without changing plan.`;
        }

        setPlanBlock(userMessage);
        uploadInFlightRef.current = false;
        setIsUploading(false);
        setStatus('idle');
        console.log('DEBUG: Blocking transcription due to plan/limit.');
        return;
      } else {
        showMessage('You do not have permission to transcribe audio. Please contact support if this is an error.', 'error');
        console.log('DEBUG: Blocking transcription due to insufficient permissions.');
        resetTranscriptionProcessUI();
        return;
      }
    }

    console.log(`DEBUG: Initiating transcription for ${Math.round(estimatedDuration/60)}-minute audio.`);

    isCancelledRef.current = false;
    setUploadPercent(0);
    setTranscribePhase('uploading');
    uploadInFlightRef.current = true;
    setIsUploading(true);
    setStatus('processing');
    abortControllerRef.current = new AbortController();

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('language_code', selectedLanguage);
    formData.append('speaker_labels_enabled', speakerLabelsEnabled);
    formData.append('user_plan', userProfile?.plan || 'free');
    formData.append('user_email', currentUser?.email || '');
    // NEW: Send user's free minutes remaining for accurate backend checks
    if (userProfile && userProfile.plan === 'free') {
      const freeMinutesRemaining = Math.max(0, 30 - (userProfile.totalMinutesUsed || 0));
      formData.append('free_minutes_remaining', freeMinutesRemaining.toString());
      formData.append('has_received_initial_free_minutes', userProfile.hasReceivedInitialFreeMinutes ? 'true' : 'false');
    }

    try {
      console.log(`DEBUG: Using unified transcription endpoint: ${RAILWAY_BACKEND_URL}/transcribe`);

      // Sent with XMLHttpRequest rather than fetch purely so the browser will
      // report upload progress. fetch cannot do that, which is why the old bar
      // had nothing real to show. The request itself is identical.
      const result = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${RAILWAY_BACKEND_URL}/transcribe`);

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            setUploadPercent((event.loaded / event.total) * 100);
          }
        };

        xhr.upload.onload = () => {
          // Everything has reached the server; from here it is the service's turn.
          setUploadPercent(100);
          setTranscribePhase('transcribing');
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch (parseError) {
              reject(new Error('The transcription service sent a reply we could not read.'));
            }
          } else {
            console.error('DEBUG: Backend transcription service failed. Status:', xhr.status, 'Text:', xhr.responseText);
            reject(new Error(`Transcription service failed with status: ${xhr.status} - ${xhr.responseText}`));
          }
        };

        xhr.onerror = () => reject(new Error('We could not reach the transcription service. Please check your connection.'));
        xhr.ontimeout = () => reject(new Error('The upload timed out.'));
        xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));

        // Keep the existing Stop button working exactly as before.
        if (abortControllerRef.current) {
          abortControllerRef.current.signal.addEventListener('abort', () => xhr.abort());
        }

        xhr.send(formData);
      });

      console.log('DEBUG: Backend transcription endpoint responded:', result);

      if (result && result.job_id) {
        const transcriptionJobId = result.job_id;
        console.log('DEBUG: Transcription job started. Processing...');
        console.log(`DEBUG: Logic used: ${result.logic_used || 'Smart service selection'}`);
        
        // Removed setUploadProgress as it was unused
        setStatus('processing');
        setJobId(transcriptionJobId);
        transcriptionIntervalRef.current = simulateProgress(() => {}, 500, -1); // Removed setTranscriptionProgress
        checkJobStatus(transcriptionJobId, transcriptionIntervalRef.current);
      } else {
        console.error(`DEBUG: Transcription service returned no job ID: ${JSON.stringify(result)}`);
        throw new Error(`Transcription service returned no job ID: ${JSON.stringify(result)}`);
      }

    } catch (transcriptionError) {
      console.error('DEBUG: Transcription failed in handleUpload catch block:', transcriptionError);
      // Removed setUploadProgress and setTranscriptionProgress as they were unused
      setStatus('failed'); 
      uploadInFlightRef.current = false;
      setIsUploading(false);
      showMessage('Transcription service is currently unavailable. Please try again later.','error');
    }
  }, [selectedFile, audioDuration, currentUser?.uid, currentUser?.email, showMessage, resetTranscriptionProcessUI, userProfile, creditBalance, selectedLanguage, speakerLabelsEnabled, checkJobStatus, refreshCredits]); // Removed RAILWAY_BACKEND_URL from dependencies

  // Copy to clipboard (now triggers CopiedNotification)
  // The old Copy / Word / TXT buttons lived here. The proofreading editor
  // now owns all of that, so every screen behaves the same way.

  // A correction made on the transcript that has just come back is saved to
  // the same record the History list reads, so the fix is not lost the moment
  // the user navigates away.
  const handleSaveFreshTranscript = useCallback(async (html) => {
    if (!currentUser?.uid || !jobId) return;
    await updateTranscription(currentUser.uid, jobId, { transcriptionText: html });
  }, [currentUser?.uid, jobId]);

  // Download as Word - now calls backend for formatted DOCX

  // TXT download - available for all users

  // Download recorded audio (Note: This is for recorded audio, not transcription results)
  // Save the recording to the client's own machine.
  //
  // This used to announce "MP3 compression complete" and then hand over the
  // untouched browser recording with an .mp3 name on it. Browsers cannot
  // record MP3, so that file was really Opus audio in a WebM container, which
  // is why playback software like ExpressScribe refused to open it. The
  // conversion now genuinely happens, on the server, and what lands in the
  // client's downloads folder is a real MP3.
  const saveBlobAs = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadRecordedAudio = useCallback(async () => {
    const blob = recordedAudioBlobRef.current;
    if (!blob) {
      showMessage('There is no recording to save just yet.', 'warning');
      return;
    }
    const stamp = Date.now();
    const rawExt = recordingExtensionRef.current || 'webm';

    if (downloadFormat !== 'mp3') {
      // "Original" means exactly that, with its true extension, so the file
      // is never mislabelled.
      saveBlobAs(blob, `recording-${stamp}.${rawExt}`);
      setTakeSaved(true);
      showMessage('Saved to your downloads, in the format your browser recorded.', 'success');
      return;
    }

    setSavingTake(true);
    showMessage('Converting your recording to MP3, one moment.', 'info');

    // A conversion that never comes back used to leave the button reading
    // "Saving" for ever, with no way out but reloading the page and losing
    // the take. It now gives up after two minutes and hands over the
    // original file, which is always better than a button that lies.
    const cancel = new AbortController();
    const giveUp = setTimeout(() => cancel.abort(), 120000);
    try {
      const form = new FormData();
      form.append('file', new File([blob], `recording-${stamp}.${rawExt}`, { type: blob.type || 'audio/webm' }));
      // "voice" encodes at 48 kbps in mono. The recording was captured in
      // mono to begin with, so the old stereo setting was making the file
      // several times larger for nothing.
      const res = await fetch(`${RAILWAY_BACKEND_URL}/compress-download?quality=voice`, {
        method: 'POST',
        body: form,
        signal: cancel.signal,
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const mp3 = await res.blob();
      if (!mp3 || mp3.size < 1024) throw new Error('Converted file came back empty');
      saveBlobAs(mp3, `recording-${stamp}.mp3`);
      setTakeSaved(true);
      showMessage('Saved as an MP3. It will open in ExpressScribe and other playback software.', 'success');
    } catch (error) {
      console.error('MP3 conversion failed:', error);
      // Never pretend. Hand over the real file, correctly named, and say so.
      saveBlobAs(blob, `recording-${stamp}.${rawExt}`);
      setTakeSaved(true);
      showMessage(
        error && error.name === 'AbortError'
          ? 'The MP3 conversion was taking too long, so we stopped waiting and saved your ' +
            'recording in its original format instead. Your audio is safe. Try saving again ' +
            'in a moment if you need an MP3.'
          : 'The MP3 conversion did not go through, so your recording has been saved in its ' +
            'original format instead. Your audio is safe. Playback software may not open it, ' +
            'so try saving again in a moment if you need an MP3.',
        'warning'
      );
    } finally {
      clearTimeout(giveUp);
      setSavingTake(false);
    }
  }, [showMessage, downloadFormat]);

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch (error) {
      showMessage('Failed to log out', 'error');
    }
  }, [logout, showMessage]);

  // Removed createMissingProfile as it was unused.
  // Removed handleUpgradeClick as it was unused.

  // Short, human plan label for the top bar (replaces the long inline plan string)
  const planLabel = (() => {
    // Until the profile has arrived we do not know which plan this is, and
    // guessing "Free plan" told paying clients the wrong thing for a moment.
    if (!userProfile) return { text: 'Checking your plan', isFree: false, pending: true };
    // Admin accounts are not on a plan at all. Showing them "Free plan" also
    // showed them Upgrade and See plans, which they must never be asked to do.
    if (isAdmin) return { text: 'Admin', isFree: false, isAdmin: true, note: 'Full access' };
    // Not an admin, but still never asked to pay.
    if (hasComplimentaryAccess) return { text: 'Full access', isFree: false, isAdmin: false, note: 'Complimentary account' };
    const p = userProfile?.plan;
    const until = userProfile?.expiresAt
      ? ' \u00b7 until ' + new Date(userProfile.expiresAt).toLocaleDateString()
      : '';
    if (p === 'Yearly Plan')    return { text: 'Yearly' + until, isFree: false };
    if (p === 'Monthly Plan')   return { text: 'Monthly' + until, isFree: false };
    if (p === 'One-Week Plan')  return { text: 'One week' + until, isFree: false };
    if (p === 'Three-Day Plan') return { text: 'Three days' + until, isFree: false };
    // A client with no plan but bought credits is a paying client. Calling
    // them "Free plan" and showing them "See plans" was both wrong and
    // insulting, so credits are checked before any free-plan wording.
    if (isOnCreditsOnly(creditBalance, userProfile)) {
      return { text: 'Pay as you go', isFree: false, note: 'Running on credits' };
    }
    if (p === 'free' && !userProfile?.hasReceivedInitialFreeMinutes) {
      return { text: 'Free trial', isFree: true };
    }
    return { text: 'Free plan', isFree: true };
  })();

  
  // Cleanup effect to ensure cancellation works
  useEffect(() => {
    return () => {
      if (isCancelledRef.current) {
        console.log('DEBUG: Component cleanup - clearing all intervals'); 
        const highestId = setInterval(() => {}, 0);
        for (let i = 1; i <= highestId; i++) {
          clearInterval(i);
          clearTimeout(i);
        }
      }
    };
  }, []);

  // NEW: State and handlers for Feedback Modal
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Close the account menu on an outside click or Escape. Without this the
  // menu had to rely on the pointer never leaving it, which made it impossible
  // to reach the items inside.
  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    const onDown = (e) => {
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e) => { if (e.key === 'Escape') setAccountMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen]);

  // eslint-disable-next-line no-unused-vars
  const [feedbackName, setFeedbackName] = useState(currentUser?.displayName || '');
  // eslint-disable-next-line no-unused-vars
  const [feedbackEmail, setFeedbackEmail] = useState(currentUser?.email || '');
  // eslint-disable-next-line no-unused-vars
  const [feedbackText, setFeedbackText] = useState('');
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);

  const handleOpenFeedback = useCallback(() => {
    setFeedbackName(currentUser?.displayName || '');
    setFeedbackEmail(currentUser?.email || '');
    setFeedbackText('');
    setShowFeedbackModal(true);
    setOpenSubmenu(null); // Close any open menu
  }, [currentUser]);

  const handleSendFeedback = useCallback(async (name, email, feedback) => {
    if (!email || !feedback.trim()) {
      showMessage('Email and Feedback are mandatory.', 'warning');
      return;
    }
    setIsSendingFeedback(true);
    try {
      await saveFeedback(name, email, feedback);
      await notifyFeedbackSubmitted(currentUser, name, email, feedback);
      showMessage('Feedback sent successfully! Thank you.','success');
      setShowFeedbackModal(false);
    } catch (error) {
      console.error('Error sending feedback:', error);
      showMessage('Failed to send feedback: ' + error.message, 'error');
    } finally {
      setIsSendingFeedback(false);
    }
  }, [currentUser, showMessage]);

  // NEW: Handler for Share functionality
  const handleShare = useCallback(async () => {
    setOpenSubmenu(null); // Close any open menu
    const shareData = {
      title: 'TypeMyworDz - Speech to Text AI',
      text: 'Check out TypeMyworDz for accurate and affordable speech-to-text AI!',
      url: window.location.origin,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        console.log('Shared successfully');
      } catch (err) {
        console.log('Share failed:', err);
        showMessage('Sharing cancelled or failed.','warning');
      }
    } else {
      // Fallback for browsers that do not support the Web Share API
      // You can offer to copy the URL or compose an email
      const fallbackText = `${shareData.title}\n${shareData.text}\n${shareData.url}`;
      
      // Option 1: Copy to clipboard
      navigator.clipboard.writeText(fallbackText)
        .then(() => setCopiedMessageVisible(true))
        .then(() => setTimeout(() => setCopiedMessageVisible(false), 2000))
        .catch(() => showMessage('Failed to copy link.','error'));

    }
  }, [showMessage]);


  // While Firebase is working out whether this person is already signed in,
  // we must not show the sign-in page. A returning client is signed in within
  // a moment, and showing them a sign-in card they never asked for, only to
  // replace it a heartbeat later, is the single most obvious sign of an app
  // that has not been finished properly.
  //
  // We also do not immediately show a loading screen, because on a fast
  // connection that would flash by just as badly. The page stays quiet for a
  // short moment, and only if the wait is genuinely long does a calm brand
  // screen appear.
  if (authLoading) {
    return (
      <div className="tm-boot">
        {bootVisible && (
          <div className="tm-boot-mark">
            <img className="tm-boot-logo" src="/brand-mark.png" alt="TypeMyworDz AI" width="176" height="176" />
            <span className="tm-boot-sub">Your Transcription Companion</span>
          </div>
        )}
      </div>
    );
  }

  // Nobody is signed in.
  //
  // The landing page is what almost every visitor should see, but the legal
  // pages must be reachable WITHOUT an account: Google's OAuth reviewer, Paddle's
  // reviewer, and any prospective client all need to read them before signing up.
  // Returning <Landing /> for every address meant the links changed the address
  // bar and then showed the landing page again, which is the bug this fixes.
  if (!currentUser && IS_TYPESCRIBE) {
    // Inside TypeScribe there is no marketing page: go straight to sign in.
    return (
      <Routes>
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/refund-policy" element={<RefundPolicy />} />
        <Route path="*" element={
          <div className="ts-embed-signin">
            <img src="/brand-mark.png" alt="TypeMyworDz" width="72" height="72" />
            <h1>Transcribe in TypeMyworDz App</h1>
            <p>Sign in or create your free account. Your audio is waiting; it will load as soon as you are in.</p>
            <div className="tm-lp-hero-card"><Login /></div>
            <p className="ts-embed-note"><strong>30 free credits</strong> on sign up. No card needed.</p>
          </div>
        } />
      </Routes>
    );
  }

  if (!currentUser) {
    return (
      <Routes>
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/refund-policy" element={<RefundPolicy />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/typing-practice" element={<TypingPractice />} />
        <Route path="/trainee-signup" element={<TraineeSignup />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    );
  }

  // A newly promoted (or reinstated) worker must accept the worker terms
  // before the Work Room opens.
  if (['pending', 'declined'].includes(userProfile?.workerTermsStatus) && !isAdmin) {
    return <WorkerTermsGate userProfile={userProfile} currentUser={currentUser} refreshUserProfile={refreshUserProfile} showMessage={showMessage} onLogout={logout} />;
  }

  // A failed trainee checkout must never fall through to the ordinary client
  // workspace. Keep only the enrollment/payment screen available so the
  // applicant can retry without receiving client-plan access.
  if (traineePaymentPending) {
    return (
      <Routes>
        <Route path="/typing-practice" element={<TypingPractice />} />
        <Route path="*" element={<TraineeSignup />} />
      </Routes>
    );
  }

return (
  <Routes>
    <Route path="/transcription/:id" element={<><TranscriptionDetail setCurrentView={setCurrentView} /><FloatingWhatsApp /></>} />
    <Route path="/transcription-editor" element={<><RichTextEditor /><FloatingWhatsApp /></>} />
    <Route path="/privacy-policy" element={<PrivacyPolicy />} />
    <Route path="/terms" element={<TermsOfService />} />
    <Route path="/refund-policy" element={<RefundPolicy />} />
    <Route path="/faq" element={<Faq />} />
    <Route path="/typing-practice" element={<TypingPractice />} />
    <Route path="/guidelines" element={<GuidelinesPage />} />
    <Route path="/trainee-signup" element={<TraineeSignup />} />
    <Route path="/dashboard" element={<><Dashboard setCurrentView={setCurrentView} standalone /><FloatingWhatsApp /></>} />
    <Route path="/gituku-furniture" element={<GitukuFurniture />} />
    <Route path="/admin" element={isAdmin ? <><AdminDashboard showMessage={showMessage} latestTranscription={latestTranscription} /><FloatingWhatsApp /></> : <Navigate to="/" />} />
    
    <Route path="/" element={
      <div className="tm-app" style={{ 
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: '#ffffff'
      }}>
        <CopiedNotification isVisible={copiedMessageVisible} />
        <FloatingWhatsApp />

        {/* ---- Application top bar ---- */}
        <div className="tm-topbar">

          <button
            type="button"
            className="tm-brand tm-brand-btn"
            onClick={() => setCurrentView('transcribe')}
            title="Back to your workspace"
            aria-label="TypeMyworDz, back to your workspace"
          >
            <img
              className="tm-brand-logo"
              src="/android-chrome-192x192.png"
              alt=""
            />
            <div className="tm-brand-text">
              <div className="tm-wordmark">
                <span className="tm-w-purple">Type</span><span className="tm-w-green">My</span><span className="tm-w-purple">worDz</span>
              </div>
              <div className="tm-slogan">Your Transcription Companion</div>
            </div>
          </button>

          <div className="tm-spacer"></div>

          <div 
            className="tm-menu" 
            onMouseLeave={() => setOpenSubmenu(null)}
          >
            <ThemeToggle />
            {/* Tools Parent Menu */}
            <div className="menu-item" onClick={() => handleToggleSubmenu('productsSubmenu')}>
                <span className="menu-text">Tools</span>
                <span className={`dropdown-arrow ${openSubmenu === 'productsSubmenu' ? 'rotated' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>
                </span>
                
                {/* Products Submenu */}
                {openSubmenu === 'productsSubmenu' && (
                    <div className={`submenu ${openSubmenu === 'productsSubmenu' ? 'open' : ''}`} id="productsSubmenu">
                        <div className="submenu-item" onClick={() => setCurrentView('transcribe')}>
                            <span className="menu-text">AI transcripts</span>
                        </div>
                        <div className="submenu-item" onClick={() => setCurrentView('ai_assistant')}>
                            <span className="menu-text">Ask TypeMyworDz</span>
                        </div>
                        <div className="submenu-item" onClick={() => setCurrentView('tools')}>
                            <span className="menu-text">Document converter</span>
                        </div>
                        <a className="submenu-item" style={{ textDecoration: 'none' }} href="/tools/merge-pdf.html" target="_blank" rel="noopener noreferrer">
                            <span className="menu-text">Merge, split, compress PDF</span>
                        </a>
                        <a className="submenu-item" style={{ textDecoration: 'none' }} href="/tools/audio-converter.html" target="_blank" rel="noopener noreferrer">
                            <span className="menu-text">Audio converter</span>
                        </a>
                        <a className="submenu-item" style={{ textDecoration: 'none' }} href="/tools/audio-recorder.html" target="_blank" rel="noopener noreferrer">
                            <span className="menu-text">TypeMyworDz App</span>
                        </a>
                        <div className="submenu-item" onClick={() => window.showComingSoon('Text-to-Speech')}>
                            <span className="menu-text">Text-to-Speech</span>
                        </div>
                    </div>
                )}
            </div>
            
            {/* Pricing Menu Item */}
            <div className="menu-item" onClick={handleOpenPricing}>
                <span className="menu-text">Pricing</span>
            </div>

            {/* Social Parent Menu */}
            <div className="menu-item" onClick={() => handleToggleSubmenu('socialSubmenu')}>
                <span className="menu-text">Social</span>
                <span className={`dropdown-arrow ${openSubmenu === 'socialSubmenu' ? 'rotated' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>
                </span>
                
                {/* Social Submenu */}
                {openSubmenu === 'socialSubmenu' && (
                    <div className={`submenu ${openSubmenu === 'socialSubmenu' ? 'open' : ''}`} id="socialSubmenu">
                        <div className="submenu-item" onClick={() => window.openDonate()}>
                            <span className="submenu-text">Donate</span>
                        </div>
                        {/* NEW: Feedback Menu Item */}
                        <div className="submenu-item" onClick={handleOpenFeedback}>
                            <span className="submenu-text">Feedback</span>
                        </div>
                        {/* NEW: Share Menu Item */}
                        <div className="submenu-item" onClick={handleShare}>
                            <span className="menu-text">Share</span>
                        </div>
                    </div>
                )}
            </div>

            {/* Privacy Policy Menu Item */}
            <div className="menu-item" onClick={handleOpenPrivacyPolicy}>
                <span className="menu-text">Legal</span>
            </div>
          </div>

          <div className="tm-account" ref={accountRef}>
            <button
              className="tm-avatar"
              onClick={() => setAccountMenuOpen(o => !o)}
              title={userProfile?.name || currentUser.email}
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
            >
              {initialsOf(userProfile?.name || currentUser.email)}
            </button>

            {accountMenuOpen && (
              <div className="tm-account-menu">
                <div className="tm-account-head">
                  <div className="tm-account-name">{userProfile?.name || 'Signed in'}</div>
                  <div className="tm-account-mail">{currentUser.email}</div>
                </div>
                <div className="tm-account-plan">
                  <span className={"tm-plan" + (planLabel.isFree ? " tm-plan-free" : "") + (planLabel.pending ? " tm-plan-pending" : "")}>{planLabel.text}</span>
                  {planLabel.isFree && (
                    <button className="tm-account-upgrade" onClick={() => { setAccountMenuOpen(false); handleOpenPricing(); }}>
                      Upgrade
                    </button>
                  )}
                </div>
                <button className="tm-account-item" onClick={() => { setAccountMenuOpen(false); setCurrentView('settings'); }}>
                  Settings
                </button>
                <button className="tm-account-item" onClick={() => { setAccountMenuOpen(false); handleOpenFeedback(); }}>
                  Send feedback
                </button>
                <button className="tm-account-item tm-account-signout" onClick={handleLogout}>
                  Sign out
                </button>
              </div>
            )}
          </div>

        </div>

        {/* ---- Workspace: sidebar on the left, everything else on the right ---- */}
        <AskProvider uid={currentUser?.uid}>
        <div className="tm-shell">

          <aside className="tm-side">

            <button
              className="tm-newbtn"
              onClick={() => {
                if (transcription) { setConfirmingNew(true); return; }
                setCurrentView('transcribe');
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
              New transcription
            </button>

            <div className="tm-navlabel">Workspace</div>

            <button
              className={"tm-nav" + (currentView === 'transcribe' ? " tm-nav-on" : "")}
              onClick={() => setCurrentView('transcribe')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z"/><path d="M18.5 11.5v.5a6.5 6.5 0 0 1-13 0v-.5M12 18.5V22"/></svg>
              Transcribe
              {workInProgress && <span className="tm-nav-open" title="A transcript is still open here">Open</span>}
            </button>

            <button
              className={"tm-nav" + (currentView === 'dashboard' ? " tm-nav-on" : "")}
              onClick={() => setCurrentView('dashboard')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h3.2l1.8 2h8A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z"/></svg>
              Dashboard
            </button>

            <button
              className={"tm-nav" + (currentView === 'messages' ? " tm-nav-on" : "")}
              onClick={() => {
                setNotificationThreadId('');
                setNotificationTab('all');
                setCurrentView('messages');
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
              <span>Notifications</span>
              {unreadMessageCount > 0 && <span className="tm-nav-badge" aria-label={`${unreadMessageCount} unread notifications`}>{unreadMessageCount > 99 ? '99+' : unreadMessageCount}</span>}
            </button>

            {!isTrainee && !isWorker && <button
              className={"tm-nav" + (currentView === 'human_transcripts' ? " tm-nav-on" : "")}
              onClick={() => setCurrentView('human_transcripts')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>
              Human Transcripts
            </button>}

            {isTrainee && (
              <button
                className={"tm-nav" + (currentView === 'trainee' ? " tm-nav-on" : "")}
                onClick={() => setCurrentView('trainee')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 4v5c0 4.6-3 8-7 9-4-1-7-4.4-7-9V7z"/><path d="M9 12l2 2 4-4"/></svg>
                Training Room
              </button>
            )}

            {isWorker && (
              <button
                className={"tm-nav" + (currentView === 'human_worker' ? " tm-nav-on" : "")}
                onClick={() => setCurrentView('human_worker')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5V6.8A2.8 2.8 0 0 1 6.8 4h10.4A2.8 2.8 0 0 1 20 6.8v12.7"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20"/><path d="M8 8h8M8 12h6"/></svg>
                Work Room
              </button>
            )}

            <button
              className={"tm-nav tm-nav-ai" + (currentView === 'ai_assistant' ? " tm-nav-on" : "")}
              onClick={() => {
                if (!isPaidAIUser(userProfile, currentUser?.email, creditBalance)) {
                  showMessage('Ask TypeMyworDz is available on the Three-Day, One-Week, Monthly and Yearly plans. Upgrade to switch it on.', 'error');
                  return;
                }
                setCurrentView('ai_assistant');
              }}
              disabled={!isPaidAIUser(userProfile, currentUser?.email, creditBalance)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20 15.5a2.5 2.5 0 0 1-2.5 2.5H8l-4 3V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5z"/></svg>
              Ask TypeMyworDz
              {!isPaidAIUser(userProfile, currentUser?.email, creditBalance) && <span className="tm-nav-lock">Upgrade</span>}
            </button>

            {/* The client's saved chats, right under the button that opens them. */}
            <AskChatList
              open={currentView === 'ai_assistant' && isPaidAIUser(userProfile, currentUser?.email, creditBalance)}
              onOpenChat={() => setCurrentView('ai_assistant')}
            />

            {isAdmin && (
              <>
                <div className="tm-navlabel">Admin</div>
                <button
                  className={"tm-nav" + (currentView === 'admin' ? " tm-nav-on" : "")}
                  onClick={() => setCurrentView('admin')}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 3l7.5 3.5v5c0 4.6-3.1 8.4-7.5 9.5-4.4-1.1-7.5-4.9-7.5-9.5v-5z"/></svg>
                  Admin
                </button>
                <button
                  className={"tm-nav" + (currentView === 'credit_admin' ? " tm-nav-on" : "")}
                  onClick={() => setCurrentView('credit_admin')}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M5 8h14M5 16h14"/></svg>
                  Credit tools
                </button>
                <a
                  className="tm-nav"
                  href="/?view=human_ops"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Opens the Human Work management in a new tab"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>
                  Human Work
                </a>
              </>
            )}

            {/* The Human Work desk account is not a full admin, so its link
                sits beside Refer &amp; earn, set apart from the main tabs. */}
            {isHumanJobAdmin && !isAdmin && (
              <>
                <div className="tm-navrule" role="separator" />
                <a
                  className="tm-nav"
                  href="/?view=human_ops"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Opens the Human Work management in a new tab"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>
                  Human Work
                </a>
              </>
            )}

            <button
              className={"tm-nav" + (currentView === 'referrals' ? " tm-nav-on" : "")}
              onClick={() => setCurrentView('referrals')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21c-4.97-3.14-8-6.4-8-10.13A4.87 4.87 0 0 1 12 7a4.87 4.87 0 0 1 8 3.87C20 14.6 16.97 17.86 12 21z"/></svg>
              Refer &amp; earn
            </button>

            <div className="tm-plancard">
              <div className={"tm-plancard-name" + (planLabel.pending ? " tm-plan-pending" : "")}>{planLabel.text}</div>
              {planLabel.pending ? null : planLabel.isFree ? (
                <button className="tm-plancard-cta" onClick={handleOpenPricing}>
                  See plans
                </button>
              ) : (
                <div className="tm-plancard-sub">
                  {planLabel.note || 'Thanks for subscribing'}
                </div>
              )}

              {/* The credit balance, straight from the server. One credit is a
                  minute of transcription or an ordinary question, so it is the
                  one number a client needs to plan their work. */}
              {creditBalance && !creditBalance.exempt && (
                <div className={"tm-credits" + (creditsExhausted(creditBalance) ? " tm-credits-out" : creditsRunningLow(creditBalance) ? " tm-credits-low" : "")}>
                  <div className="tm-credits-n">{describeCredits(spendableCredits(creditBalance))}</div>
                  <div className="tm-credits-cap">1 credit is a minute of audio, or one question</div>

                  {creditsAreFrozen(creditBalance) ? (
                    <div className="tm-credits-note">
                      {describeCredits(frozenCredits(creditBalance))} waiting. They come back the moment you pick a plan.
                    </div>
                  ) : creditsExhausted(creditBalance) ? (
                    <div className="tm-credits-note">You have used everything for now.</div>
                  ) : creditsRunningLow(creditBalance) ? (
                    <div className="tm-credits-note">Running low.</div>
                  ) : null}

                  <button
                    type="button"
                    className={`tm-credits-link${spendableCredits(creditBalance) > 0 ? ' tm-credits-link-green' : ' tm-credits-link-red'}`}
                    onClick={() => setCurrentView('credits')}
                  >
                    {spendableCredits(creditBalance) > 0 ? 'Credits running low? Top up.' : 'No credits left? Top up.'}
                  </button>

                </div>
              )}
            </div>

          </aside>

          <main className="tm-main">
            {IS_TYPESCRIBE && (
              <div className="ts-audio-bar" role="region" aria-label="Audio from TypeMyworDz App">
                <div className="ts-audio-info">
                  <span className="ts-audio-label">TypeMyworDz App audio</span>
                  <span className="ts-audio-name">{scribeNote || (scribeAudio ? scribeAudio.name : 'Record or open audio in TypeMyworDz App, then bring it here.')}</span>
                </div>
                <button type="button" className="ts-audio-btn" disabled={scribeLoading || isUploading} onClick={useTypeScribeAudio}>
                  {scribeLoading ? 'Loading\u2026' : 'Use the audio in TypeMyworDz App'}
                </button>
              </div>
            )}

        {activeNotificationAlerts.length > 0 && (
          <section className="tm-notification-rail" aria-label="Important notifications" aria-live="polite">
            <div className="tm-notification-rail-head">
              <strong>{activeNotificationAlerts.length === 1 ? 'Important update' : `${activeNotificationAlerts.length} important updates`}</strong>
              <button type="button" onClick={() => { setNotificationTab('all'); setNotificationThreadId(''); setCurrentView('messages'); }}>View Notifications</button>
            </div>
            {activeNotificationAlerts.slice(0, 3).map((item) => (
              <NotificationAlert key={item.id} item={item} onOpenNotification={openNotification} onDismissNotification={dismissNotification} />
            ))}
            {activeNotificationAlerts.length > 3 && <button type="button" className="tm-notification-rail-more" onClick={() => { setNotificationTab('all'); setNotificationThreadId(''); setCurrentView('messages'); }}>See all {activeNotificationAlerts.length} updates</button>}
          </section>
        )}

        {/* A client who walks away from a finished transcript and then comes
            back has no way of knowing it is still sitting under Transcribe.
            Several of them clicked New transcription instead, which starts a
            fresh job and looks like their work vanished. This says plainly
            where the work is and offers one click back to it. */}
        {workInProgress && (
          <div className="tm-resume">
            <span className="tm-resume-text">
              Your transcript is still open. Nothing has been lost.
            </span>
            <button
              type="button"
              className="tm-resume-btn"
              onClick={() => setCurrentView('transcribe')}
            >
              Go back to it
            </button>
          </div>
        )}

        {/* UPDATED: AnimatedBroadcastBoard - moved to occupy the space where "Logged in as..." was, made larger and more beautiful */}
        {currentView === 'transcribe' && !IS_TYPESCRIBE && (
          <div style={{
            display: 'flex',
            justifyContent: 'center',
            padding: '16px 20px 4px'
          }}>
            <div style={{
              width: '100%',
              maxWidth: '800px',
              backgroundColor: 'transparent',
              borderRadius: '10px',
              boxShadow: 'none',
              border: 'none',
              padding: '0',
              boxSizing: 'border-box', 
              textAlign: 'center'
            }}>
              <AnimatedBroadcastBoard
                onNavigate={(view) => {
                  if (view === 'feedback') { handleOpenFeedback(); return; }
                  if (view === 'editor') { window.location.href = '/transcription-editor'; return; }
                  setCurrentView(view);
                }}
              />
            </div>
          </div>
        )}
        {/* Conditional Rendering for different views */}
        {currentView === 'messages' ? (
          <NotificationsCenter
            notifications={notifications}
            unreadCount={unreadMessageCount}
            loading={notificationsLoading}
            activeTab={notificationTab}
            onTabChange={setNotificationTab}
            onOpenNotification={openNotification}
            onDismissNotification={dismissNotification}
            selectedThreadId={notificationThreadId}
            onMessagesRead={refreshUnreadMessageCount}
            showMessage={showMessage}
          />
        ) : currentView === 'trainee' ? (
          <TraineeDashboard onBack={() => setCurrentView('transcribe')} onOpenWork={() => setCurrentView('human_worker')} showMessage={showMessage} />
        ) : currentView === 'human_transcripts' ? (
          <HumanTranscription
            onBack={() => setCurrentView('transcribe')}
            onOpenFiles={() => setCurrentView('dashboard')}
            onTopUp={() => setCurrentView('credits')}
            showMessage={showMessage}
          />
        ) : currentView === 'human_worker' ? (
          <HumanJobWorkspace mode="worker" initialJobId={selectedHumanJobId} initialSegmentId={selectedHumanSegmentId} onInitialJobHandled={() => { setSelectedHumanJobId(''); setSelectedHumanSegmentId(''); }} onBack={() => setCurrentView('transcribe')} showMessage={showMessage} />
        ) : currentView === 'human_ops' ? (
          <HumanJobWorkspace mode="admin" recordedAudioFile={adminRecordedAudio?.uid === currentUser?.uid && isHumanJobAdminEmail(currentUser?.email) ? adminRecordedAudio.file : null} onRecordedAudioReady={(file) => { if (isHumanJobAdminEmail(currentUser?.email)) setAdminRecordedAudio({ uid: currentUser.uid, file }); }} initialJobId={selectedHumanJobId} initialSegmentId={selectedHumanSegmentId} onInitialJobHandled={() => { setSelectedHumanJobId(''); setSelectedHumanSegmentId(''); }} restricted={!isAdmin} onBack={() => setCurrentView('transcribe')} showMessage={showMessage} />
        ) : currentView === 'human_job' ? (
          <HumanJobWorkspace mode="client" initialJobId={selectedHumanJobId} initialSegmentId={selectedHumanSegmentId} onInitialJobHandled={() => { setSelectedHumanJobId(''); setSelectedHumanSegmentId(''); }} onBack={() => setCurrentView('dashboard')} showMessage={showMessage} />
        ) : currentView === 'pricing' ? (
          <Pricing
            mode="plans"
            isSignedIn={!!currentUser?.email}
            currentPlan={userProfile?.plan || 'free'}
            onBuy={(itemId, countryCode) => initializePayment(itemId, countryCode)}
            onGoTo={setCurrentView}
          />
        ) : currentView === 'tools' ? (
          <DocumentConverter />
        ) : currentView === 'credits' ? (
          <Pricing
            mode="credits"
            isSignedIn={!!currentUser?.email}
            currentPlan={userProfile?.plan || 'free'}
            onBuy={(itemId, countryCode) => initializePayment(itemId, countryCode)}
            onGoTo={setCurrentView}
          />
        ) : currentView === 'credit_history' ? (
          <CreditHistory showMessage={showMessage} onBack={() => setCurrentView('dashboard')} />
        ) : currentView === 'admin' ? (
          <AdminDashboard showMessage={showMessage} latestTranscription={latestTranscription} />
        ) : currentView === 'credit_admin' ? (
          <CreditHistory admin showMessage={showMessage} />
        ) : currentView === 'ai_assistant' ? (
          <AskTypeMyworDz
            userPlan={userProfile?.plan || 'free'}
            userEmail={currentUser?.email || ''}
            userId={currentUser?.uid || ''}
            canUse={isPaidAIUser(userProfile, currentUser?.email, creditBalance)}
            onUpgrade={() => setCurrentView('pricing')}
          />
        ) : currentView === 'settings' ? (
          <Settings
            userPlan={userProfile?.plan || 'free'}
            userEmail={currentUser?.email || ''}
            canUseAI={isPaidAIUser(userProfile, currentUser?.email, creditBalance)}
            onUpgrade={() => setCurrentView('pricing')}
          />
        ) : currentView === 'referrals' ? (
          <Referrals
            userId={currentUser?.uid || ''}
            userEmail={currentUser?.email || ''}
          />
          ) : currentView === 'dashboard' ? (
          <Dashboard
            setCurrentView={setCurrentView}
            onOpenHumanJob={(jobId) => { setSelectedHumanJobId(jobId); setCurrentView('human_job'); }}
          />
        ) : (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-start',
            padding: '20px',
            maxWidth: '800px',
            margin: '0 auto'
          }}>
            <main style={{ 
              width: '100%',
              padding: '0',
            }}>
              <ConfirmDialog
                open={confirmingNew}
                title="Start a new transcription?"
                body="This clears the workspace so you can upload the next file. Your current transcript is already saved in Dashboard, so nothing is lost, and you can reopen it there whenever you like."
                confirmLabel="Start a new one"
                cancelLabel="Stay here"
                onConfirm={() => { setConfirmingNew(false); resetTranscriptionProcessUI(); setCurrentView('transcribe'); }}
                onCancel={() => setConfirmingNew(false)}
              />
              <ConfirmDialog
                open={confirmReRecord}
                title="Record over the one you have?"
                body="The recording you just made has not been saved or transcribed yet, and starting a new one will replace it for good. Save a copy first if you might still want it."
                confirmLabel="Record a new one"
                cancelLabel="Keep what I have"
                tone="danger"
                onConfirm={() => { setConfirmReRecord(false); beginRecording(); }}
                onCancel={() => setConfirmReRecord(false)}
              />
              <ConfirmDialog
                open={confirmingCancel}
                title="Stop this transcription?"
                body="The work done so far will be lost and you will need to start again. Your file stays selected."
                confirmLabel="Stop it"
                cancelLabel="Keep going"
                tone="danger"
                onConfirm={() => { setConfirmingCancel(false); handleCancelUpload(); }}
                onCancel={() => setConfirmingCancel(false)}
              />
              {planBlock && (
                <div className="tm-blocked" role="alert">
                  <div className="tm-blocked-text">
                    <strong>{planBlock}</strong>
                    <span>Your file is still selected. Choose a plan and it will be ready to go.</span>
                  </div>
                  <div className="tm-blocked-acts">
                    <button type="button" className="tm-blocked-go" onClick={() => setCurrentView('pricing')}>
                      See plans
                    </button>
                    <button type="button" className="tm-blocked-go" onClick={() => setCurrentView('credits')}>
                      Top up credits
                    </button>
                    <button type="button" className="tm-blocked-x" onClick={() => setPlanBlock(null)}>
                      Not now
                    </button>
                  </div>
                </div>
              )}
              {!hasComplimentaryAccess && userProfile && userProfile.plan === 'free'
                && spendableFor(creditBalance, userProfile) <= 0 && (
                <div className="tm-need" role="status">
                  <div className="tm-need-text">
                    <strong>You have no credits left.</strong>
                    A plan gives you credits every period, or you can buy credits on
                    their own. Either one unlocks everything.
                  </div>
                  <div className="tm-need-acts">
                    <button type="button" className="tm-need-go" onClick={() => setCurrentView('pricing')}>
                      See plans
                    </button>
                    <button type="button" className="tm-need-alt" onClick={() => setCurrentView('credits')}>
                      Top up credits
                    </button>
                  </div>
                </div>
              )}

              <div style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e5e6ea',
                borderRadius: '12px',
                padding: '28px',
                marginBottom: '30px',
                textAlign: 'center',
                boxShadow: 'none'
              }}>
                <h2 style={{ 
                  color: '#1a1b1f', 
                  margin: '0 0 22px 0',
                  fontSize: '1.25rem',
                  fontWeight: '600'
                }}>
                  New transcription
                </h2>
                
                {!IS_TYPESCRIBE && (
                <div style={{ marginBottom: '30px' }}>
                  <h3 style={{ 
                    color: '#6b6d76', 
                    margin: '0 0 14px 0',
                    fontSize: '12px',
                    fontWeight: '600',
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase'
                  }}>
                    Record audio
                  </h3>
                  
                  {backupFound && !isRecording && !recordedAudioBlobRef.current && (
                    <div className="tm-rec-warn" role="status" style={{ marginBottom: '16px' }}>
                      <strong>You have an unsaved recording from last time.</strong>{' '}
                      <button type="button" onClick={recoverBackup} style={recBtnStyle('alt', false, true)}>Recover it</button>{' '}
                      <button type="button" onClick={() => { recordingBackup.clearBackup(); setBackupFound(false); }} style={recBtnStyle('quiet', false, true)}>Discard</button>
                    </div>
                  )}

                  <div className="tm-recording-timer" aria-live="polite" style={{ fontFamily: 'Georgia, serif', fontSize: '46px', fontWeight: 700, lineHeight: 1.1, color: '#14161a', fontVariantNumeric: 'tabular-nums', margin: '0' }}>
                    {formatTime(recordingTime)}
                  </div>
                  <div role="status" style={{ minHeight: '22px', fontSize: '14px', color: '#858a95', margin: '4px 0 14px' }}>
                    {isRecording
                      ? (manualPaused
                          ? 'Paused'
                          : silencePaused
                            ? 'Paused during silence. Listening for audio.'
                            : (recMarks.length ? `Recording. Mark at ${recMarks[recMarks.length - 1]}` : 'Recording'))
                      : (recordedAudioBlobRef.current ? 'Done. Transcribe it, or save a copy first.' : 'Ready to record')}
                  </div>
                  {isRecording && (
                    <div
                      className={`tm-waveform${audioDetected ? ' tm-waveform-live' : ''}${(silencePaused || manualPaused) ? ' tm-waveform-paused' : ''}`}
                      role="img"
                      aria-label={audioDetected ? 'Microphone waveform showing audio levels' : 'Waiting for microphone audio'}
                    >
                      <span className="tm-waveform-baseline" aria-hidden="true" />
                      {Array.from({ length: 32 }, (_, index) => {
                        const pulse = 0.32 + Math.abs(Math.sin(index * 0.72 + recordingTime * 0.9)) * 0.68;
                        const scale = Math.max(0.22, Math.min(1.35, 0.22 + audioLevel * 1.75 * pulse));
                        return (
                          <span
                            key={index}
                            className={audioDetected ? 'tm-wave-bar tm-wave-bar-live' : 'tm-wave-bar'}
                            style={{ transform: `scaleY(${scale})`, animationDelay: `${index * 26}ms` }}
                          />
                        );
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button type="button" onClick={startRecording} disabled={isRecording} style={recBtnStyle('go', isRecording)}>Record</button>
                    <button type="button" onClick={togglePauseRecording} disabled={!isRecording} style={recBtnStyle('alt', !isRecording)}>{(manualPaused || silencePaused) ? 'Resume' : 'Pause'}</button>
                    <button type="button" onClick={stopRecording} disabled={!isRecording} style={recBtnStyle('stop', !isRecording)}>Stop</button>
                    <button type="button" onClick={markMoment} disabled={!isRecording} style={recBtnStyle('alt', !isRecording)}>Mark</button>
                  </div>

                  <div style={{ maxWidth: '420px', margin: '16px auto 0', textAlign: 'left' }}>
                    <label htmlFor="recQuality" style={{ display: 'block', fontSize: '13px', color: '#858a95' }}>Quality</label>
                    <select
                      id="recQuality"
                      value={recQuality}
                      disabled={isRecording}
                      onChange={(e) => setRecQuality(e.target.value)}
                      style={{ width: '100%', padding: '9px', marginTop: '4px', border: '1px solid #e5e6ea', borderRadius: '8px', fontFamily: 'inherit', fontSize: '14px', background: '#fff' }}
                    >
                      <option value="speech">Speech, smallest file</option>
                      <option value="standard">Standard, clear voice</option>
                      <option value="high">High, music or noisy rooms</option>
                    </select>
                    <label className="tm-auto-pause-toggle" style={{ marginTop: '14px' }}>
                      <input
                        type="checkbox"
                        checked={autoPauseEnabled}
                        onChange={(event) => setAutoPauseEnabled(event.target.checked)}
                      />
                      <span>Skip long silences while recording (works best with a well set up microphone)</span>
                    </label>
                  </div>

                  <div className="tm-rec-hint">
                    {isRecording
                      ? `Press ${formatRecorderShortcut(readRecorderShortcut(currentUser?.uid))} to stop.`
                      : `Press ${formatRecorderShortcut(readRecorderShortcut(currentUser?.uid))} to start recording, or Ctrl+Shift+O to choose a file.`}
                  </div>

                  {recordedAudioBlobRef.current && !isRecording && (
                    <div role="status" style={{ marginTop: '18px', borderTop: '1px solid #eceef1', paddingTop: '16px', textAlign: 'left' }}>
                      <strong style={{ color: '#1a1b1f' }}>{recordingChoice ? 'Your recording is ready' : 'Your recording'}</strong>
                      {recPreviewUrl && (
                        <RecordingPlayer src={recPreviewUrl} durationHint={audioDuration} userId={currentUser?.uid} />
                      )}
                      <div className="tm-rec-warn" style={{ marginTop: 0 }}>
                        {takeSaved
                          ? 'A copy is saved on your computer. '
                          : 'You can transcribe it now, or save a copy to your computer first. Saving a copy is worth doing on anything important: if a transcription ever fails, you still have the audio. '}
                        It is also kept safely on this device until you transcribe, save or discard it.
                      </div>
                      {recMarks.length > 0 && (
                        <div style={{ fontSize: '13px', color: '#858a95', marginTop: '10px' }}>Marks: {recMarks.join(', ')}</div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '12px 0 10px', flexWrap: 'wrap' }}>
                        <label htmlFor="downloadFormat" style={{ color: '#1a1b1f', fontWeight: '500', fontSize: '14px' }}>
                          Download Format:
                        </label>
                        <select
                          id="downloadFormat"
                          value={downloadFormat}
                          onChange={(e) => setDownloadFormat(e.target.value)}
                          style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #d5d7dd', fontFamily: 'inherit', fontSize: '14px', background: '#fff' }}
                        >
                          <option value="mp3">MP3, plays anywhere</option>
                          <option value="original">Original, exactly as recorded</option>
                        </select>
                      </div>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {recordingChoice && (
                          <button type="button" disabled={savingTake} onClick={() => { setRecordingChoice(false); handleUpload(); }} style={recBtnStyle('go', savingTake)}>
                            Transcribe it
                          </button>
                        )}
                        <button type="button" onClick={downloadRecordedAudio} disabled={savingTake} style={recBtnStyle('alt', savingTake)}>
                          {savingTake ? 'Preparing your file\u2026' : (downloadFormat === 'mp3' ? 'Save a copy as MP3' : 'Save a copy as recorded')}
                        </button>
                        {recordingChoice && (
                          <button
                            type="button"
                            disabled={savingTake}
                            onClick={() => { if (confirmDiscard) discardTake(); else setConfirmDiscard(true); }}
                            style={recBtnStyle('quiet', savingTake)}
                          >
                            {confirmDiscard ? 'Click again to discard' : 'Discard it'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                )}
                <div style={IS_TYPESCRIBE ? { paddingTop: 0 } : {
                  borderTop: '1px solid #eceef1',
                  paddingTop: '26px'
                }}>
                  <h3 style={{ 
                    color: '#6b6d76', 
                    margin: '0 0 14px 0',
                    fontSize: '12px',
                    fontWeight: '600',
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase'
                  }}>
                    {IS_TYPESCRIBE ? 'Choose a file' : 'Or upload a file'}
                  </h3>
                  <div style={{
                    border: '1px dashed #ccced4',
                    borderRadius: '10px',
                    padding: '22px',
                    marginBottom: '20px',
                    backgroundColor: '#fafafb'
                  }}>
                    <input
                      className="tm-file"
                      type="file"
                      accept="audio/mp3,audio/mpeg,audio/*,video/*"
                      onChange={handleFileSelect}
                    />
                    {selectedFile && (
                      <div style={{
                        backgroundColor: '#fff',
                        color: '#1e7e34',
                        padding: '10px',
                        borderRadius: '5px',
                        marginTop: '10px'
                      }}>
                        Selected: {selectedFile.name}
                        <div style={{ fontSize: '12px', marginTop: '5px', opacity: '0.8' }}>
                          Ready for transcription
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px' }}>
                    <label htmlFor="languageSelect" style={{ color: '#1a1b1f', fontWeight: '500', fontSize: '14px' }}>
                      Language
                    </label>
                    <select
                      id="languageSelect"
                      value={selectedLanguage}
                      onChange={(e) => setSelectedLanguage(e.target.value)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '7px',
                        border: '1px solid #d5d7dd',
                        fontFamily: 'inherit',
                        fontSize: '14px',
                        background: '#fff'
                      }}
                    >
                      <option value="en">English (Default)</option>
                      <option value="es">Spanish</option>
                      <option value="fr">French</option>
                      <option value="de">German</option>
                      <option value="it">Italian</option>
                      <option value="pt">Portuguese</option>
                      <option value="ru">Russian</option>
                      <option value="zh">Chinese</option>
                      <option value="ja">Japanese</option>
                      <option value="ko">Korean</option>
                    </select>
                  </div>
                  
                  <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px' }}>
                    <label htmlFor="speakerLabelsSelect" style={{ color: '#1a1b1f', fontWeight: '500', fontSize: '14px' }}>
                      Speaker tags
                    </label>
                    <select
                      id="speakerLabelsSelect"
                      value={speakerLabelsEnabled ? "true" : "false"}
                      onChange={(e) => setSpeakerLabelsEnabled(e.target.value === "true")}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '7px',
                        border: '1px solid #d5d7dd',
                        fontFamily: 'inherit',
                        fontSize: '14px',
                        background: '#fff'
                      }}
                    >
                      <option value="false">No Speakers (Default)</option>
                      <option value="true">With Speakers</option>
                    </select>
                  </div>

                  {(status === 'processing' || status === 'uploading') && (
                    <TranscribeProgress
                      phase={transcribePhase}
                      uploadPercent={uploadPercent}
                      expectedSeconds={Math.max(10, (audioDuration || 0) * 0.3)}
                      onCancel={() => setConfirmingCancel(true)}
                    />
                  )}

                  <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', marginTop: '30px' }}>
                    {status === 'idle' && !isUploading && selectedFile && (
                      <button
                        onClick={handleUpload}
                        disabled={!selectedFile || isUploading}
                        style={{
                          padding: '12px 26px',
                          fontSize: '15px',
                          fontWeight: 600,
                          backgroundColor: (!selectedFile || isUploading) ? '#adb2bb' : '#28a745',
                          color: 'white',
                          border: 'none',
                          borderRadius: '8px',
                          cursor: (!selectedFile || isUploading) ? 'not-allowed' : 'pointer',
                          boxShadow: 'none'
                        }}
                      >
                        Start transcription
                      </button>
                    )}

                    {/* Cancel now lives inside the progress panel, beside the
                        thing it cancels, rather than as a large red pill. */}
                  </div>
                </div>
              </div>
              {status && (status === 'completed' || status === 'failed') && (
                <div style={{
                  backgroundColor: status === 'completed' ? 'rgba(212, 237, 218, 0.95)' : 'rgba(255, 243, 205, 0.95)',
                  border: `2px solid ${status === 'completed' ? '#27ae60' : '#f39c12'}`,
                  borderRadius: '10px',
                  padding: '20px',
                  marginBottom: '30px',
                  textAlign: 'center'
                }}>
                  <h3 style={{ 
                    color: status === 'completed' ? '#27ae60' : '#f39c12',
                    margin: '0'
                  }}>
                    {status ==='completed'?'Transcription Completed!':`Status: ${status}`}
                  </h3>
                  {status === 'failed' && (
                    <>
                      <p style={{ margin: '10px 0 0 0', color: '#666' }}>
                        That job did not finish. This is most often a dropped
                        connection. Your file is still selected, so you can simply
                        try again.
                      </p>
                      {selectedFile && (
                        <button
                          type="button"
                          className="tm-retry"
                          disabled={isUploading}
                          onClick={() => { setStatus('idle'); handleUpload(); }}
                        >
                          {isUploading ? 'Working\u2026' : 'Try again'}
                        </button>
                      )}
                    </>
                  )}
                  {status === 'completed' && (
                    <p className="tm-keepnote">
                      Your transcript is saved and waiting in Dashboard, so you can move
                      around the app freely and come back to it whenever you like. We do
                      not keep your recording, so when you return to proofread, open the
                      transcript and pick the audio file from your own computer to play
                      it alongside.
                    </p>
                  )}
                </div>
              )}
              
              {transcription && (
                <TranscriptEditor
                  fileName={selectedFile ? selectedFile.name : 'Your transcript'}
                  rawText={transcription}
                  segments={transcriptSegments}
                  durationSeconds={audioDuration || 0}
                  audioFile={selectedFile}
                  onSave={handleSaveFreshTranscript}
                  onAskAI={isPaidAIUser(userProfile, currentUser?.email, creditBalance) ? () => setCurrentView('ai_assistant') : null}
                  canUseAI={isPaidAIUser(userProfile, currentUser?.email, creditBalance)}
                  showHumanRequest
                  onHumanTopUp={() => setCurrentView('credits')}
                />
              )}

              {transcription && status === 'completed' && ['info@typemywordz.ai', 'typemywordz@gmail.com', 'gracenyaitara@gmail.com', 'donotgrowweary95@gmail.com', 'priscillamuthoni010@gmail.com'].includes((currentUser?.email || '').trim().toLowerCase()) && (
                <FormatWithGuidelines transcript={transcription} fileName={selectedFile ? selectedFile.name : ''} />
              )}

              {transcription && (
                <AskPanel
                  transcript={transcription}
                  userPlan={userProfile?.plan || 'free'}
                  userEmail={currentUser?.email || ''}
                  userId={currentUser?.uid || ''}
                  canUse={isPaidAIUser(userProfile, currentUser?.email, creditBalance)}
                  onUpgrade={() => setCurrentView('pricing')}
                  defaultOpen
                />
              )}

              {transcription && (
                <p className="tm-result-note">
                  This transcript is saved. You can come back to it any time from{' '}
                  <button type="button" className="tm-result-link" onClick={() => setCurrentView('dashboard')}>
                    Dashboard
                  </button>.
                </p>
              )}
            </main>
          </div>
        )}
        <footer className="tm-footer">
          <span>© {new Date().getFullYear()} TypeMyworDz</span>
          <span className="tm-footer-links">
            <Link to="/privacy-policy">Privacy &amp; Security</Link>
            <Link to="/terms">Terms of Service</Link>
          </span>
        </footer>

          </main>
        </div>
        </AskProvider>

        <FeedbackModal
          show={showFeedbackModal}
          onClose={() => setShowFeedbackModal(false)}
          onSend={handleSendFeedback}
          userName={currentUser?.displayName}
          userEmail={currentUser?.email}
          isSending={isSendingFeedback}
        />
      </div>
    } />
  </Routes>
);
}

// Main App Component with AuthProvider (existing, no changes needed here)
function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          {/* Standalone routes that don't require auth check */}
          <Route path="/transcription-editor" element={<RichTextEditor />} />
          <Route path="/transcription/:id" element={<TranscriptionDetail />} />
          {/* Try the proofreading editor on a sample transcript, no minutes spent. */}
          <Route path="/editor-demo" element={<EditorDemo />} />
          <Route path="/pricing" element={<PublicPricing />} />
          
          {/* Main app routes */}
          <Route path="/*" element={<AppContent />} /> 
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
