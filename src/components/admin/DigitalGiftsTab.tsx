import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  db,
  auth,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  storage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
  handleFirestoreError,
  OperationType,
} from '../../firebase';
import {
  Gift,
  Plus,
  Trash2,
  Edit2,
  Copy,
  Check,
  ExternalLink,
  Upload,
  Link as LinkIcon,
  Lock,
  Unlock,
  Snowflake,
  PartyPopper,
  Loader2,
  BookOpen,
  Headphones,
  Image as ImageIcon,
  X,
  Library,
  Users,
  Repeat,
  Search,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Cloud,
  Zap,
} from 'lucide-react';
import { DigitalGift, EpubSourceType, GiftBook, GiftOccasion } from '../../types/gifts';
import { formatGiftFileSize, generateSalt, hashGiftPassword } from '../../utils/giftCrypto';
import {
  AppleCompatibilityReport,
  extractEpubMetadataAndCover,
} from '../../utils/epubCoverExtractor';
import {
  convertEpubForAppleBooksLocally,
  detectClientProcessingCapabilities,
  WorkerPerformanceSnapshot,
} from '../../utils/epubLocalAppleConverter';
import { ConversionPerformanceMonitor } from './ConversionPerformanceMonitor';

const BookCoverThumb: React.FC<{
  coverUrl?: string;
  title: string;
  author: string;
  className?: string;
  compact?: boolean;
}> = ({ coverUrl, title, author, className = 'w-24 aspect-[2/3]', compact = false }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl]);

  if (coverUrl && !failed) {
    return (
      <div
        className={`relative overflow-hidden rounded-xl border border-ink/15 bg-paper shadow-sm shrink-0 ${className}`}
      >
        <img
          src={coverUrl}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-ink/15 bg-gradient-to-br from-stone-800 via-stone-900 to-neutral-950 text-amber-100 flex flex-col justify-between shrink-0 shadow-sm ${
        compact ? 'p-1.5' : 'p-2.5'
      } ${className}`}
    >
      <div className="flex items-center justify-between opacity-75">
        {!compact && <span className="text-[9px] uppercase tracking-wider font-medium">EPUB</span>}
        <Headphones size={compact ? 11 : 13} className="text-amber-300 ml-auto" />
      </div>
      <div className="min-w-0">
        <div
          className={`font-serif font-semibold leading-tight line-clamp-3 ${
            compact ? 'text-[9px]' : 'text-xs'
          }`}
        >
          {title || 'Lydbok'}
        </div>
        {!compact && author && (
          <div className="text-[10px] text-amber-200/70 truncate mt-0.5">{author}</div>
        )}
      </div>
    </div>
  );
};

interface UserRecord {
  id: string;
  email: string;
  displayName?: string;
  role?: string;
  approved?: boolean;
}

interface DigitalGiftsTabProps {
  preselectedRecipientUid?: string | null;
  onClearPreselectedRecipient?: () => void;
}

type BookSourceMode = 'library' | 'upload' | 'external';
type ActiveViewTab = 'gifts' | 'library';

export const DigitalGiftsTab: React.FC<DigitalGiftsTabProps> = ({
  preselectedRecipientUid,
  onClearPreselectedRecipient,
}) => {
  const [gifts, setGifts] = useState<DigitalGift[]>([]);
  const [giftBooks, setGiftBooks] = useState<GiftBook[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveViewTab>('gifts');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingGift, setEditingGift] = useState<DigitalGift | null>(null);

  // Recipients state
  const [selectedRecipientUids, setSelectedRecipientUids] = useState<string[]>([]);
  const [recipientNameOverride, setRecipientNameOverride] = useState('');
  const [recipientSearch, setRecipientSearch] = useState('');

  // Gift metadata state
  const [occasion, setOccasion] = useState<GiftOccasion>('christmas');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [narrator, setNarrator] = useState('');
  const [senderName, setSenderName] = useState('Kianosh');
  const [message, setMessage] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');

  // Book / EPUB source state
  const [bookSourceMode, setBookSourceMode] = useState<BookSourceMode>('upload');
  const [selectedLibraryBookId, setSelectedLibraryBookId] = useState<string>('');
  const [saveExternalToLibrary, setSaveExternalToLibrary] = useState(true);
  const [epubSourceType, setEpubSourceType] = useState<EpubSourceType>('storage');
  const [epubUrl, setEpubUrl] = useState('');
  const [storagePath, setStoragePath] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);

  const [pendingEpubFile, setPendingEpubFile] = useState<File | null>(null);
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [pendingCoverPreviewUrl, setPendingCoverPreviewUrl] = useState<string>('');
  const [pendingAppleReport, setPendingAppleReport] = useState<AppleCompatibilityReport | null>(null);
  const [extractingEpubMeta, setExtractingEpubMeta] = useState(false);
  const [updatingCoverBookId, setUpdatingCoverBookId] = useState<string | null>(null);
  const [checkingAppleBookId, setCheckingAppleBookId] = useState<string | null>(null);
  const [checkingAllApple, setCheckingAllApple] = useState(false);
  const [convertingPendingApple, setConvertingPendingApple] = useState(false);
  const [convertingAppleBookId, setConvertingAppleBookId] = useState<string | null>(null);
  const [appleConversionProgress, setAppleConversionProgress] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const clientCaps = useMemo(() => detectClientProcessingCapabilities(), []);
  const [clientSideProcessing, setClientSideProcessing] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gift_epub_client_processing');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [runtimeFallbackNotice, setRuntimeFallbackNotice] = useState<string | null>(null);
  const [workerPerfSnapshot, setWorkerPerfSnapshot] = useState<WorkerPerformanceSnapshot | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('gift_epub_client_processing', String(clientSideProcessing));
    } catch {
      // Ignore storage errors
    }
  }, [clientSideProcessing]);

  const usingClientEngine = clientSideProcessing && clientCaps.canRunClientSide;

  // Password state
  const [passwordInput, setPasswordInput] = useState('');
  const [clearExistingPassword, setClearExistingPassword] = useState(false);

  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filterOccasion, setFilterOccasion] = useState<'all' | GiftOccasion>('all');

  useEffect(() => {
    if (!pendingCoverFile) {
      setPendingCoverPreviewUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(pendingCoverFile);
    setPendingCoverPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [pendingCoverFile]);

  useEffect(() => {
    const qGifts = query(collection(db, 'digital_gifts'), orderBy('createdAt', 'desc'));
    const unsubGifts = onSnapshot(
      qGifts,
      (snap) => {
        setGifts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DigitalGift, 'id'>) })));
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'digital_gifts');
        setLoading(false);
      }
    );

    const qBooks = query(collection(db, 'gift_books'), orderBy('createdAt', 'desc'));
    const unsubBooks = onSnapshot(
      qBooks,
      (snap) => {
        setGiftBooks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GiftBook, 'id'>) })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'gift_books', true);
      }
    );

    const qUsers = query(collection(db, 'users'), orderBy('email', 'asc'));
    const unsubUsers = onSnapshot(
      qUsers,
      (snap) => {
        setUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserRecord, 'id'>) })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users', true);
      }
    );

    return () => {
      unsubGifts();
      unsubBooks();
      unsubUsers();
    };
  }, []);

  const resetForm = (preferredMode?: BookSourceMode) => {
    setEditingGift(null);
    setSelectedRecipientUids([]);
    setRecipientNameOverride('');
    setRecipientSearch('');
    setOccasion('christmas');
    setTitle('');
    setAuthor('');
    setNarrator('');
    setSenderName('Kianosh');
    setMessage('');
    setCoverImageUrl('');
    const defaultMode: BookSourceMode =
      preferredMode || (giftBooks.length > 0 ? 'library' : 'upload');
    setBookSourceMode(defaultMode);
    setSelectedLibraryBookId('');
    setSaveExternalToLibrary(true);
    setEpubSourceType(defaultMode === 'external' ? 'external' : 'storage');
    setEpubUrl('');
    setStoragePath('');
    setFileName('');
    setFileSizeBytes(0);
    setPendingEpubFile(null);
    setPendingCoverFile(null);
    setPendingAppleReport(null);
    setUploadProgress(null);
    setPasswordInput('');
    setClearExistingPassword(false);
  };

  // Support jumping directly from "User Directory -> Send Gift"
  useEffect(() => {
    if (!preselectedRecipientUid || users.length === 0) return;
    const target = users.find((u) => u.id === preselectedRecipientUid);
    if (target) {
      resetForm();
      setSelectedRecipientUids([target.id]);
      setRecipientNameOverride(target.displayName || target.email.split('@')[0]);
      setIsFormOpen(true);
      setActiveTab('gifts');
      onClearPreselectedRecipient?.();
    }
  }, [preselectedRecipientUid, users, onClearPreselectedRecipient]);

  const applyLibraryBook = (book: GiftBook) => {
    setSelectedLibraryBookId(book.id);
    setTitle(book.title);
    setAuthor(book.author);
    setNarrator(book.narrator || '');
    setCoverImageUrl(book.coverImageUrl || '');
    setEpubSourceType(book.epubSourceType);
    setEpubUrl(book.epubUrl);
    setStoragePath(book.storagePath || '');
    setFileName(book.fileName || '');
    setFileSizeBytes(book.fileSizeBytes || 0);
    setPendingEpubFile(null);
    setPendingCoverFile(null);
  };

  const handleOpenWithBook = (book: GiftBook) => {
    resetForm('library');
    setBookSourceMode('library');
    applyLibraryBook(book);
    setIsFormOpen(true);
    setActiveTab('gifts');
  };

  const handleReuseFromGift = (gift: DigitalGift) => {
    resetForm(gift.libraryBookId ? 'library' : gift.epubSourceType === 'external' ? 'external' : 'upload');
    if (gift.libraryBookId) {
      const matchedBook = giftBooks.find((b) => b.id === gift.libraryBookId);
      if (matchedBook) {
        setBookSourceMode('library');
        applyLibraryBook(matchedBook);
      } else {
        setBookSourceMode(gift.epubSourceType === 'external' ? 'external' : 'upload');
        setSelectedLibraryBookId(gift.libraryBookId);
      }
    } else {
      setBookSourceMode(gift.epubSourceType === 'external' ? 'external' : 'upload');
      setSelectedLibraryBookId('');
    }
    setOccasion(gift.occasion);
    setTitle(gift.title);
    setAuthor(gift.author);
    setNarrator(gift.narrator || '');
    setSenderName(gift.senderName || 'Kianosh');
    setMessage(gift.message || '');
    setCoverImageUrl(gift.coverImageUrl || '');
    setEpubSourceType(gift.epubSourceType);
    setEpubUrl(gift.epubUrl);
    setStoragePath(gift.storagePath || '');
    setFileName(gift.fileName || '');
    setFileSizeBytes(gift.fileSizeBytes || 0);
    setIsFormOpen(true);
    setActiveTab('gifts');
  };

  const handleEditGift = (gift: DigitalGift) => {
    setEditingGift(gift);
    setSelectedRecipientUids([gift.recipientUid]);
    setRecipientNameOverride(gift.recipientName);
    setRecipientSearch('');
    setOccasion(gift.occasion);
    setTitle(gift.title);
    setAuthor(gift.author);
    setNarrator(gift.narrator || '');
    setSenderName(gift.senderName || 'Kianosh');
    setMessage(gift.message || '');
    setCoverImageUrl(gift.coverImageUrl || '');
    setSelectedLibraryBookId(gift.libraryBookId || '');
    if (gift.libraryBookId && giftBooks.some((b) => b.id === gift.libraryBookId)) {
      setBookSourceMode('library');
    } else {
      setBookSourceMode(gift.epubSourceType === 'external' ? 'external' : 'upload');
    }
    setEpubSourceType(gift.epubSourceType);
    setEpubUrl(gift.epubUrl);
    setStoragePath(gift.storagePath || '');
    setFileName(gift.fileName || '');
    setFileSizeBytes(gift.fileSizeBytes || 0);
    setPendingEpubFile(null);
    setPendingCoverFile(null);
    setUploadProgress(null);
    setPasswordInput('');
    setClearExistingPassword(false);
    setIsFormOpen(true);
    setActiveTab('gifts');
  };

  const toggleRecipientUid = (uid: string) => {
    if (editingGift) {
      setSelectedRecipientUids([uid]);
      const match = users.find((u) => u.id === uid);
      if (match) {
        setRecipientNameOverride(match.displayName || match.email.split('@')[0]);
      }
      return;
    }

    setSelectedRecipientUids((prev) => {
      const next = prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid];
      if (next.length === 1) {
        const match = users.find((u) => u.id === next[0]);
        if (match) {
          setRecipientNameOverride(match.displayName || match.email.split('@')[0]);
        }
      } else {
        setRecipientNameOverride('');
      }
      return next;
    });
  };

  const uploadFileToStorage = (file: File, path: string, trackProgress = false): Promise<string> => {
    return new Promise((resolve, reject) => {
      const storageRef = ref(storage, path);
      const task = uploadBytesResumable(storageRef, file);
      task.on(
        'state_changed',
        (snapshot) => {
          if (trackProgress && snapshot.totalBytes > 0) {
            setUploadProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          }
        },
        (error) => reject(error),
        async () => {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        }
      );
    });
  };

  const handleSaveGift = async (e: React.FormEvent) => {
    e.preventDefault();

    const selectedUsers = selectedRecipientUids
      .map((uid) => users.find((u) => u.id === uid))
      .filter((u): u is UserRecord => Boolean(u));

    if (selectedUsers.length === 0) {
      setStatusMessage({ type: 'error', text: 'Velg minst én mottaker fra brukerlisten.' });
      return;
    }
    if (!title.trim() || !author.trim()) {
      setStatusMessage({ type: 'error', text: 'Fyll inn tittel og forfatter for lydboken.' });
      return;
    }

    if (bookSourceMode === 'library' && !epubUrl.trim()) {
      setStatusMessage({ type: 'error', text: 'Velg en lydbok fra biblioteket.' });
      return;
    }
    if (bookSourceMode === 'external' && !epubUrl.trim()) {
      setStatusMessage({ type: 'error', text: 'Lim inn en nedlastingslenke for EPUB-filen.' });
      return;
    }
    if (bookSourceMode === 'upload' && !pendingEpubFile && !epubUrl.trim()) {
      setStatusMessage({ type: 'error', text: 'Last opp en EPUB-fil før du lagrer gaven.' });
      return;
    }

    setSaving(true);
    setStatusMessage(null);

    try {
      let finalEpubSourceType: EpubSourceType =
        bookSourceMode === 'external'
          ? 'external'
          : bookSourceMode === 'upload'
          ? 'storage'
          : epubSourceType;
      let finalEpubUrl = epubUrl.trim();
      let finalStoragePath = storagePath;
      let finalFileName = fileName;
      let finalFileSizeBytes = fileSizeBytes;
      let finalCoverUrl = coverImageUrl.trim();
      let finalLibraryBookId = selectedLibraryBookId.trim();

      // Determine whether we are creating a new library entry (fresh upload or external opted-in)
      const needsNewUpload = bookSourceMode === 'upload' && Boolean(pendingEpubFile);
      const shouldSaveExternalBook =
        bookSourceMode === 'external' && saveExternalToLibrary && !finalLibraryBookId;

      if (needsNewUpload && pendingEpubFile) {
        const bookDocRef = doc(collection(db, 'gift_books'));
        const bookId = bookDocRef.id;
        const cleanName = pendingEpubFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const nextPath = `gift_library/${bookId}/${cleanName}`;

        finalEpubUrl = await uploadFileToStorage(pendingEpubFile, nextPath, true);
        finalStoragePath = nextPath;
        finalFileName = pendingEpubFile.name;
        finalFileSizeBytes = pendingEpubFile.size;
        finalEpubSourceType = 'storage';
        finalLibraryBookId = bookId;

        if (pendingCoverFile) {
          const cleanCover = pendingCoverFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const coverPath = `gift_library/${bookId}/cover_${cleanCover}`;
          finalCoverUrl = await uploadFileToStorage(pendingCoverFile, coverPath, false);
        }

        const bookPayload: Record<string, any> = {
          title: title.trim(),
          author: author.trim(),
          epubSourceType: 'storage',
          epubUrl: finalEpubUrl,
          storagePath: finalStoragePath,
          fileName: finalFileName,
          fileSizeBytes: finalFileSizeBytes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (narrator.trim()) bookPayload.narrator = narrator.trim();
        if (finalCoverUrl) bookPayload.coverImageUrl = finalCoverUrl;
        if (pendingAppleReport) {
          bookPayload.appleCompatible = pendingAppleReport.compatible;
          bookPayload.appleIssues = pendingAppleReport.issues.slice(0, 10);
          bookPayload.appleCheckedAt = serverTimestamp();
        }

        await setDoc(bookDocRef, bookPayload);
      } else {
        // Handle cover upload separately if user picked a cover image without re-uploading EPUB
        if (pendingCoverFile) {
          const coverFolder = finalLibraryBookId || doc(collection(db, 'gift_books')).id;
          const cleanCover = pendingCoverFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const coverPath = `gift_library/${coverFolder}/cover_${Date.now()}_${cleanCover}`;
          finalCoverUrl = await uploadFileToStorage(pendingCoverFile, coverPath, false);

          if (finalLibraryBookId && giftBooks.some((b) => b.id === finalLibraryBookId)) {
            await updateDoc(doc(db, 'gift_books', finalLibraryBookId), {
              coverImageUrl: finalCoverUrl,
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (bookSourceMode === 'external') {
          finalStoragePath = '';
          if (!finalFileName) {
            finalFileName = `${title.trim().replace(/\s+/g, '_')}.epub`;
          }
          if (shouldSaveExternalBook) {
            const bookDocRef = doc(collection(db, 'gift_books'));
            finalLibraryBookId = bookDocRef.id;
            const bookPayload: Record<string, any> = {
              title: title.trim(),
              author: author.trim(),
              epubSourceType: 'external',
              epubUrl: finalEpubUrl,
              fileName: finalFileName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (narrator.trim()) bookPayload.narrator = narrator.trim();
            if (finalCoverUrl) bookPayload.coverImageUrl = finalCoverUrl;
            if (finalFileSizeBytes > 0) bookPayload.fileSizeBytes = finalFileSizeBytes;

            await setDoc(bookDocRef, bookPayload);
          }
        }
      }

      // Compute password hash once for the batch
      let hasPassword = false;
      let passwordSalt = '';
      let passwordHash = '';

      if (passwordInput.trim().length > 0) {
        passwordSalt = generateSalt();
        passwordHash = await hashGiftPassword(passwordInput.trim(), passwordSalt);
        hasPassword = true;
      } else if (editingGift && editingGift.hasPassword && !clearExistingPassword) {
        hasPassword = true;
        passwordSalt = editingGift.passwordSalt || '';
        passwordHash = editingGift.passwordHash || '';
      }

      if (editingGift) {
        const singleUser = selectedUsers[0];
        const targetDocRef = doc(db, 'digital_gifts', editingGift.id);
        const payload: Record<string, any> = {
          recipientUid: singleUser.id,
          recipientName:
            recipientNameOverride.trim() ||
            singleUser.displayName ||
            singleUser.email.split('@')[0],
          recipientEmail: singleUser.email,
          occasion,
          title: title.trim(),
          author: author.trim(),
          senderName: senderName.trim() || 'Kianosh',
          message: message.trim(),
          epubSourceType: finalEpubSourceType,
          epubUrl: finalEpubUrl,
          hasPassword,
          updatedAt: serverTimestamp(),
        };

        if (finalLibraryBookId) payload.libraryBookId = finalLibraryBookId;
        if (narrator.trim()) payload.narrator = narrator.trim();
        if (finalCoverUrl) payload.coverImageUrl = finalCoverUrl;
        if (finalStoragePath) payload.storagePath = finalStoragePath;
        if (finalFileName) payload.fileName = finalFileName;
        if (finalFileSizeBytes > 0) payload.fileSizeBytes = finalFileSizeBytes;
        if (hasPassword && passwordSalt && passwordHash) {
          payload.passwordSalt = passwordSalt;
          payload.passwordHash = passwordHash;
        }

        await updateDoc(targetDocRef, payload);
        setStatusMessage({ type: 'success', text: 'Gaven ble oppdatert.' });
      } else {
        // Create one gift document per selected recipient sharing the exact same EPUB/library asset
        for (const targetUser of selectedUsers) {
          const giftDocRef = doc(collection(db, 'digital_gifts'));
          const resolvedRecipientName =
            selectedUsers.length === 1 && recipientNameOverride.trim()
              ? recipientNameOverride.trim()
              : targetUser.displayName || targetUser.email.split('@')[0];

          const payload: Record<string, any> = {
            recipientUid: targetUser.id,
            recipientName: resolvedRecipientName,
            recipientEmail: targetUser.email,
            occasion,
            title: title.trim(),
            author: author.trim(),
            senderName: senderName.trim() || 'Kianosh',
            message: message.trim(),
            epubSourceType: finalEpubSourceType,
            epubUrl: finalEpubUrl,
            hasPassword,
            openedAt: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          if (finalLibraryBookId) payload.libraryBookId = finalLibraryBookId;
          if (narrator.trim()) payload.narrator = narrator.trim();
          if (finalCoverUrl) payload.coverImageUrl = finalCoverUrl;
          if (finalStoragePath) payload.storagePath = finalStoragePath;
          if (finalFileName) payload.fileName = finalFileName;
          if (finalFileSizeBytes > 0) payload.fileSizeBytes = finalFileSizeBytes;
          if (hasPassword && passwordSalt && passwordHash) {
            payload.passwordSalt = passwordSalt;
            payload.passwordHash = passwordHash;
          }

          await setDoc(giftDocRef, payload);
        }

        setStatusMessage({
          type: 'success',
          text:
            selectedUsers.length === 1
              ? 'Digital gave opprettet og knyttet til mottakerens side!'
              : `${selectedUsers.length} digitale gaver opprettet med samme lydbokfil!`,
        });
      }

      resetForm();
      setIsFormOpen(false);
    } catch (err: any) {
      console.error('Error saving gift:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Kunne ikke lagre gaven. Kontroller rettigheter og felter.',
      });
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  };

  const handleDeleteGift = async (gift: DigitalGift) => {
    try {
      const isSharedLibraryAsset =
        Boolean(gift.libraryBookId) ||
        Boolean(gift.storagePath && gift.storagePath.startsWith('gift_library/'));
      const usedElsewhere = Boolean(
        gift.storagePath &&
          gifts.some((g) => g.id !== gift.id && g.storagePath === gift.storagePath)
      );

      // Only delete underlying Storage object for legacy single-recipient files not used anywhere else
      if (
        gift.epubSourceType === 'storage' &&
        gift.storagePath &&
        !isSharedLibraryAsset &&
        !usedElsewhere
      ) {
        try {
          await deleteObject(ref(storage, gift.storagePath));
        } catch {
          // Ignore missing storage object errors
        }
      }

      await deleteDoc(doc(db, 'digital_gifts', gift.id));
      setStatusMessage({ type: 'success', text: `Slettet gaven «${gift.title}».` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `digital_gifts/${gift.id}`);
    }
  };

  const handleDeleteLibraryBook = async (book: GiftBook) => {
    try {
      const stillReferencedByGift = gifts.some(
        (g) =>
          g.libraryBookId === book.id ||
          (book.storagePath && g.storagePath === book.storagePath)
      );

      if (book.epubSourceType === 'storage' && book.storagePath && !stillReferencedByGift) {
        try {
          await deleteObject(ref(storage, book.storagePath));
        } catch {
          // Ignore missing storage object errors
        }
      }

      await deleteDoc(doc(db, 'gift_books', book.id));
      setStatusMessage({
        type: 'success',
        text: stillReferencedByGift
          ? `Fjernet «${book.title}» fra biblioteklisten (filen beholdes for aktive mottakere).`
          : `Slettet «${book.title}» fra lydbok-biblioteket.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `gift_books/${book.id}`);
    }
  };

  const handleUploadLibraryBookCover = async (book: GiftBook, file: File) => {
    setUpdatingCoverBookId(book.id);
    setStatusMessage(null);
    try {
      const cleanCover = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const coverPath = `gift_library/${book.id}/cover_${Date.now()}_${cleanCover}`;
      const newCoverUrl = await uploadFileToStorage(file, coverPath, false);

      await updateDoc(doc(db, 'gift_books', book.id), {
        coverImageUrl: newCoverUrl,
        updatedAt: serverTimestamp(),
      });

      // Sync cover image to existing gifts linked to this book that don't have a cover yet
      const linkedGifts = gifts.filter(
        (g) =>
          (g.libraryBookId === book.id ||
            (book.storagePath && g.storagePath === book.storagePath)) &&
          !g.coverImageUrl
      );
      for (const g of linkedGifts) {
        await updateDoc(doc(db, 'digital_gifts', g.id), {
          coverImageUrl: newCoverUrl,
          updatedAt: serverTimestamp(),
        });
      }

      setStatusMessage({
        type: 'success',
        text: `Bokcover lagret for «${book.title}».`,
      });
    } catch (err: any) {
      console.error('Error uploading library cover:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Kunne ikke laste opp bokcover.',
      });
    } finally {
      setUpdatingCoverBookId(null);
    }
  };

  const handleExtractCoverFromLibraryBook = async (book: GiftBook) => {
    if (!book.epubUrl) return;
    setUpdatingCoverBookId(book.id);
    setStatusMessage(null);
    try {
      const response = await fetch(book.epubUrl);
      if (!response.ok) {
        throw new Error('Kunne ikke laste ned EPUB-filen for å lese ut omslag.');
      }
      const blob = await response.blob();
      const epubFile = new File([blob], book.fileName || `${book.title}.epub`, {
        type: 'application/epub+zip',
      });
      const extracted = await extractEpubMetadataAndCover(epubFile);
      if (!extracted?.coverFile) {
        setStatusMessage({
          type: 'error',
          text: `Fant ikke innebygd omslagsbilde i «${book.title}». Last opp et bilde manuelt i stedet.`,
        });
        return;
      }
      await handleUploadLibraryBookCover(book, extracted.coverFile);
    } catch (err: any) {
      console.error('Error extracting EPUB cover:', err);
      setStatusMessage({
        type: 'error',
        text:
          err?.message ||
          'Kunne ikke hente omslag automatisk fra EPUB-filen. Prøv manuell bildeopplasting.',
      });
    } finally {
      setUpdatingCoverBookId(null);
    }
  };

  const handleCheckAppleForLibraryBook = async (
    book: GiftBook,
    silent = false
  ): Promise<boolean> => {
    if (!book.epubUrl) return false;
    setCheckingAppleBookId(book.id);
    if (!silent) setStatusMessage(null);
    try {
      const response = await fetch(book.epubUrl);
      if (!response.ok) {
        throw new Error('Kunne ikke hente EPUB-filen for Apple-sjekk.');
      }
      const blob = await response.blob();
      const epubFile = new File([blob], book.fileName || `${book.title}.epub`, {
        type: 'application/epub+zip',
      });
      const extracted = await extractEpubMetadataAndCover(epubFile);
      const report = extracted?.appleReport || {
        compatible: false,
        issues: ['Kunne ikke lese EPUB-strukturen for Apple Books-kontroll.'],
      };

      await updateDoc(doc(db, 'gift_books', book.id), {
        appleCompatible: report.compatible,
        appleIssues: report.issues.slice(0, 10),
        appleCheckedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (!silent) {
        setStatusMessage({
          type: report.compatible ? 'success' : 'error',
          text: report.compatible
            ? `«${book.title}» ser kompatibel ut med Apple Books.`
            : `Varsel for «${book.title}»: ${report.issues[0] || 'Fungerer trolig ikke med Apple Books.'}`,
        });
      }
      return true;
    } catch (err: any) {
      console.error('Error checking Apple Books compatibility:', err);
      if (!silent) {
        setStatusMessage({
          type: 'error',
          text:
            book.epubSourceType === 'external'
              ? `Kunne ikke sjekke ekstern lenke for «${book.title}» (eksterne lenker blokkerer ofte direkte filkontroll i nettleseren).`
              : err?.message || `Kunne ikke kontrollere «${book.title}» for Apple Books.`,
        });
      }
      return false;
    } finally {
      setCheckingAppleBookId(null);
    }
  };

  const handleCheckAllUncheckedBooks = async () => {
    const unchecked = giftBooks.filter(
      (b) => b.epubSourceType === 'storage' && b.appleCompatible === undefined
    );
    if (unchecked.length === 0) return;
    setCheckingAllApple(true);
    setStatusMessage(null);
    let checked = 0;
    for (const book of unchecked) {
      const ok = await handleCheckAppleForLibraryBook(book, true);
      if (ok) checked += 1;
    }
    setCheckingAllApple(false);
    setStatusMessage({
      type: 'success',
      text: `Kontrollerte Apple Books-støtte for ${checked} av ${unchecked.length} lydbøker.`,
    });
  };

  const buildAppleConvertedFileName = (originalName: string): string => {
    const trimmed = (originalName || 'lydbok.epub').trim();
    const withoutExt = trimmed.replace(/\.epub$/i, '');
    const base = withoutExt.endsWith('_apple') ? withoutExt : `${withoutExt}_apple`;
    return `${base}.epub`;
  };

  const readApiErrorMessage = async (response: Response, fallback: string): Promise<string> => {
    try {
      const text = await response.text();
      if (text) {
        try {
          const parsed = JSON.parse(text);
          if (parsed?.error) return String(parsed.error);
        } catch {
          // Not JSON
        }
      }
    } catch {
      // Ignore read failure
    }
    return `${fallback} (HTTP ${response.status})`;
  };

  const convertEpubFileForApple = async (
    file: File,
    onProgress?: (msg: string) => void
  ): Promise<{ convertedFile: File; changes: string[] }> => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Du må være logget inn som admin for å konvertere lydbøker.');
    }

    const getAuthHeaders = async (extra?: Record<string, string>) => {
      const idToken = await currentUser.getIdToken();
      return {
        Authorization: `Bearer ${idToken}`,
        ...extra,
      };
    };

    onProgress?.('Initialiserer konvertering...');
    const initRes = await fetch('/api/epub/convert-apple/init', {
      method: 'POST',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ fileName: file.name, totalBytes: file.size }),
    });
    if (!initRes.ok) {
      throw new Error(
        await readApiErrorMessage(initRes, 'Kunne ikke starte Apple Books-konvertering.')
      );
    }

    const { jobId, chunkSizeBytes } = (await initRes.json()) as {
      jobId: string;
      chunkSizeBytes: number;
    };
    const chunkSize = Math.max(512 * 1024, chunkSizeBytes || 4 * 1024 * 1024);

    try {
      // 1. Upload EPUB in <= 4 MB chunks (avoids Cloud Run 32 MiB request limit)
      const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize;
        const end = Math.min(file.size, start + chunkSize);
        const slice = file.slice(start, end);
        onProgress?.(`Sender EPUB til konvertering (${i + 1}/${totalChunks})...`);

        const chunkRes = await fetch(`/api/epub/convert-apple/chunk/${encodeURIComponent(jobId)}`, {
          method: 'POST',
          headers: await getAuthHeaders({ 'Content-Type': 'application/octet-stream' }),
          body: slice,
        });
        if (!chunkRes.ok) {
          throw new Error(
            await readApiErrorMessage(chunkRes, 'Kunne ikke sende EPUB-filen til serveren.')
          );
        }
      }

      // 2. Start async conversion job
      onProgress?.('Starter konvertering på serveren...');
      const startRes = await fetch(`/api/epub/convert-apple/start/${encodeURIComponent(jobId)}`, {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      if (!startRes.ok) {
        throw new Error(
          await readApiErrorMessage(startRes, 'Kunne ikke starte konverteringsjobben.')
        );
      }

      // 3. Poll until conversion completes
      let outputSize = 0;
      let changes: string[] = [];
      const startedAt = Date.now();
      const MAX_WAIT_MS = 15 * 60 * 1000;

      while (true) {
        if (Date.now() - startedAt > MAX_WAIT_MS) {
          throw new Error('Konverteringen tok for lang tid (tidsavbrudd).');
        }
        await new Promise((r) => setTimeout(r, 1200));

        const statusRes = await fetch(
          `/api/epub/convert-apple/status/${encodeURIComponent(jobId)}`,
          {
            headers: await getAuthHeaders(),
          }
        );
        if (!statusRes.ok) {
          throw new Error(
            await readApiErrorMessage(statusRes, 'Kunne ikke lese status på konverteringen.')
          );
        }

        const statusData = (await statusRes.json()) as {
          status: 'uploading' | 'converting' | 'ready' | 'error';
          progressMessage?: string;
          error?: string;
          outputSize?: number;
          changes?: string[];
        };

        if (statusData.progressMessage) {
          onProgress?.(statusData.progressMessage);
        }
        if (statusData.status === 'error') {
          throw new Error(
            statusData.error || 'Kunne ikke konvertere EPUB-filen for Apple Books.'
          );
        }
        if (statusData.status === 'ready') {
          outputSize = Number(statusData.outputSize || 0);
          changes = Array.isArray(statusData.changes) ? statusData.changes : [];
          break;
        }
      }

      if (outputSize <= 0) {
        throw new Error('Konvertert EPUB-fil var tom.');
      }

      // 4. Download converted EPUB in <= 4 MB chunks
      const downloadedParts: Blob[] = [];
      let offset = 0;
      let dlPart = 0;
      const totalDlParts = Math.max(1, Math.ceil(outputSize / chunkSize));

      while (offset < outputSize) {
        dlPart += 1;
        onProgress?.(`Henter konvertert EPUB (${dlPart}/${totalDlParts})...`);
        const len = Math.min(chunkSize, outputSize - offset);
        const dlRes = await fetch(
          `/api/epub/convert-apple/download/${encodeURIComponent(jobId)}?offset=${offset}&length=${len}`,
          {
            headers: await getAuthHeaders(),
          }
        );
        if (!dlRes.ok) {
          throw new Error(
            await readApiErrorMessage(dlRes, 'Kunne ikke laste ned konvertert EPUB-fil.')
          );
        }
        const partBlob = await dlRes.blob();
        if (partBlob.size === 0) {
          throw new Error('Avbrutt nedlasting av konvertert EPUB.');
        }
        downloadedParts.push(partBlob);
        offset += partBlob.size;
      }

      const convertedBlob = new Blob(downloadedParts, { type: 'application/epub+zip' });
      const convertedName = buildAppleConvertedFileName(file.name);
      const convertedFile = new File([convertedBlob], convertedName, {
        type: 'application/epub+zip',
      });

      return { convertedFile, changes };
    } finally {
      // Best-effort cleanup of temp server files
      getAuthHeaders()
        .then((headers) =>
          fetch(`/api/epub/convert-apple/${encodeURIComponent(jobId)}`, {
            method: 'DELETE',
            headers,
            keepalive: true,
          })
        )
        .catch(() => {});
    }
  };

  const handleConvertPendingEpubForApple = async (
    requestedMode: 'local' | 'server' = usingClientEngine ? 'local' : 'server'
  ) => {
    if (!pendingEpubFile) return;
    const effectiveMode: 'local' | 'server' =
      requestedMode === 'local' && clientCaps.canRunClientSide ? 'local' : 'server';

    setConvertingPendingApple(true);
    setRuntimeFallbackNotice(null);
    if (effectiveMode === 'local') {
      setWorkerPerfSnapshot({
        isRunning: true,
        phase: 'unpacking',
        totalThreads: Math.max(1, Math.min(clientCaps.hardwareThreads, 8)),
        activeThreads: 0,
        cpuUsagePercent: 0,
        perThreadLoad: Array(Math.max(1, Math.min(clientCaps.hardwareThreads, 8))).fill(0),
        completedJobs: 0,
        totalJobs: 0,
        elapsedMs: 0,
        lastMeasureMs: 0,
      });
    } else {
      setWorkerPerfSnapshot(null);
    }
    setAppleConversionProgress(
      effectiveMode === 'local'
        ? 'Starter lokal flerkjerne-konvertering (Web Workers)...'
        : 'Forbereder skybasert konvertering...'
    );
    setStatusMessage(null);
    try {
      let convertedFile: File;
      let changes: string[];
      let modeTimingText = '';

      if (effectiveMode === 'local') {
        try {
          const res = await convertEpubForAppleBooksLocally(
            pendingEpubFile,
            setAppleConversionProgress,
            setWorkerPerfSnapshot
          );
          convertedFile = res.convertedFile;
          changes = res.changes;
          modeTimingText = ` på ${(res.durationMs / 1000).toFixed(1)} sek (${res.workerCount} CPU-tråder)`;
        } catch (localErr: any) {
          const msg = localErr?.message || '';
          const canFallbackToCloud =
            /dekode|Web Audio|Web Worker|Nettleseren/i.test(msg);
          if (!canFallbackToCloud) {
            throw localErr;
          }
          setRuntimeFallbackNotice(
            `${msg} Systemet byttet automatisk til skybasert prosessering. Bruk oppdatert Chrome, Edge eller Firefox med maskinvareakselerasjon på for lokal konvertering av dette lydformatet.`
          );
          setAppleConversionProgress(
            'Lokal dekoding ikke støttet for dette formatet — bytter til skybasert prosessering...'
          );
          const res = await convertEpubFileForApple(
            pendingEpubFile,
            setAppleConversionProgress
          );
          convertedFile = res.convertedFile;
          changes = res.changes;
          modeTimingText = ' (skybasert fallback)';
        }
      } else {
        const res = await convertEpubFileForApple(
          pendingEpubFile,
          setAppleConversionProgress
        );
        convertedFile = res.convertedFile;
        changes = res.changes;
      }

      await handleEpubFilePicked(convertedFile);
      setStatusMessage({
        type: 'success',
        text:
          changes.length > 0
            ? `Konvertert for Apple Books${modeTimingText} (${changes.join(', ')}). Filen er nå klar til lagring.`
            : `EPUB-filen er konvertert${modeTimingText} og pakket om for Apple Books.`,
      });
    } catch (err: any) {
      console.warn('Apple Books conversion failed for pending EPUB:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Kunne ikke konvertere EPUB-filen for Apple Books.',
      });
    } finally {
      setConvertingPendingApple(false);
      setAppleConversionProgress('');
    }
  };

  const handleConvertLibraryBookForApple = async (
    book: GiftBook,
    requestedMode: 'local' | 'server' = usingClientEngine ? 'local' : 'server'
  ) => {
    if (!book.epubUrl) return;
    const effectiveMode: 'local' | 'server' =
      requestedMode === 'local' && clientCaps.canRunClientSide ? 'local' : 'server';

    setConvertingAppleBookId(book.id);
    setRuntimeFallbackNotice(null);
    if (effectiveMode === 'local') {
      setWorkerPerfSnapshot({
        isRunning: true,
        phase: 'unpacking',
        totalThreads: Math.max(1, Math.min(clientCaps.hardwareThreads, 8)),
        activeThreads: 0,
        cpuUsagePercent: 0,
        perThreadLoad: Array(Math.max(1, Math.min(clientCaps.hardwareThreads, 8))).fill(0),
        completedJobs: 0,
        totalJobs: 0,
        elapsedMs: 0,
        lastMeasureMs: 0,
      });
    } else {
      setWorkerPerfSnapshot(null);
    }
    setAppleConversionProgress('Laster ned EPUB fra biblioteket...');
    setStatusMessage(null);
    try {
      const response = await fetch(book.epubUrl);
      if (!response.ok) {
        throw new Error('Kunne ikke hente EPUB-filen fra biblioteket for konvertering.');
      }
      const blob = await response.blob();
      const sourceFile = new File([blob], book.fileName || `${book.title}.epub`, {
        type: 'application/epub+zip',
      });

      let convertedFile: File;
      let changes: string[];
      let modeTimingText = '';

      if (effectiveMode === 'local') {
        try {
          const res = await convertEpubForAppleBooksLocally(
            sourceFile,
            setAppleConversionProgress,
            setWorkerPerfSnapshot
          );
          convertedFile = res.convertedFile;
          changes = res.changes;
          modeTimingText = ` lokalt på ${(res.durationMs / 1000).toFixed(1)} sek (${res.workerCount} CPU-tråder)`;
        } catch (localErr: any) {
          const msg = localErr?.message || '';
          const canFallbackToCloud =
            /dekode|Web Audio|Web Worker|Nettleseren/i.test(msg);
          if (!canFallbackToCloud) {
            throw localErr;
          }
          setRuntimeFallbackNotice(
            `${msg} Systemet byttet automatisk til skybasert prosessering. Bruk oppdatert Chrome, Edge eller Firefox med maskinvareakselerasjon på for lokal konvertering av dette lydformatet.`
          );
          setAppleConversionProgress(
            'Lokal dekoding ikke støttet for dette formatet — bytter til skybasert prosessering...'
          );
          const res = await convertEpubFileForApple(
            sourceFile,
            setAppleConversionProgress
          );
          convertedFile = res.convertedFile;
          changes = res.changes;
          modeTimingText = ' i skyen (automatisk fallback)';
        }
      } else {
        const res = await convertEpubFileForApple(
          sourceFile,
          setAppleConversionProgress
        );
        convertedFile = res.convertedFile;
        changes = res.changes;
        modeTimingText = ' i skyen';
      }

      setAppleConversionProgress('Verifiserer og laster opp konvertert EPUB...');
      const extracted = await extractEpubMetadataAndCover(convertedFile);
      const report: AppleCompatibilityReport = extracted?.appleReport || {
        compatible: false,
        issues: ['Kunne ikke verifisere Apple Books-kompatibilitet etter konvertering.'],
      };

      const cleanFile = convertedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const newStoragePath = `gift_library/${book.id}/${Date.now()}_${cleanFile}`;
      const newEpubUrl = await uploadFileToStorage(convertedFile, newStoragePath, false);

      await updateDoc(doc(db, 'gift_books', book.id), {
        epubSourceType: 'storage',
        epubUrl: newEpubUrl,
        storagePath: newStoragePath,
        fileName: convertedFile.name,
        fileSizeBytes: convertedFile.size,
        appleCompatible: report.compatible,
        appleIssues: report.issues.slice(0, 10),
        appleCheckedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const linkedGifts = gifts.filter(
        (g) =>
          g.libraryBookId === book.id ||
          (book.storagePath && g.storagePath === book.storagePath)
      );
      for (const g of linkedGifts) {
        await updateDoc(doc(db, 'digital_gifts', g.id), {
          epubSourceType: 'storage',
          epubUrl: newEpubUrl,
          storagePath: newStoragePath,
          fileName: convertedFile.name,
          fileSizeBytes: convertedFile.size,
          updatedAt: serverTimestamp(),
        });
      }

      if (selectedLibraryBookId === book.id) {
        setEpubSourceType('storage');
        setEpubUrl(newEpubUrl);
        setStoragePath(newStoragePath);
        setFileName(convertedFile.name);
        setFileSizeBytes(convertedFile.size);
      }

      const oldPath = book.storagePath;
      const oldPathUsedElsewhere = Boolean(
        oldPath && giftBooks.some((b) => b.id !== book.id && b.storagePath === oldPath)
      );
      if (
        book.epubSourceType === 'storage' &&
        oldPath &&
        oldPath !== newStoragePath &&
        !oldPathUsedElsewhere
      ) {
        try {
          await deleteObject(ref(storage, oldPath));
        } catch {
          // Ignore missing storage object errors
        }
      }

      setStatusMessage({
        type: report.compatible ? 'success' : 'error',
        text: report.compatible
          ? `«${book.title}» ble konvertert${modeTimingText} for Apple Books (${changes.length > 0 ? changes.join(', ') : 'oppdatert EPUB3-pakke'}) og er klar for både iPhone/Mac og Android.`
          : `«${book.title}» ble oppdatert, men har fortsatt varsler: ${report.issues[0] || 'Ukjent feil.'}`,
      });
    } catch (err: any) {
      console.warn('Apple Books conversion failed for library book:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || `Kunne ikke konvertere «${book.title}» for Apple Books.`,
      });
    } finally {
      setConvertingAppleBookId(null);
      setAppleConversionProgress('');
    }
  };

  const handleEpubFilePicked = async (file: File | null) => {
    setPendingEpubFile(file);
    setPendingAppleReport(null);
    if (!file) return;

    if (!title.trim()) {
      setTitle(file.name.replace(/\.epub$/i, '').replace(/[_-]+/g, ' '));
    }

    setExtractingEpubMeta(true);
    try {
      const info = await extractEpubMetadataAndCover(file);
      if (info) {
        setPendingAppleReport(info.appleReport);
        if (info.title) {
          setTitle((prev) =>
            !prev.trim() || prev === file.name.replace(/\.epub$/i, '').replace(/[_-]+/g, ' ')
              ? info.title!
              : prev
          );
        }
        if (info.author && !author.trim()) {
          setAuthor(info.author);
        }
        if (info.coverFile && !pendingCoverFile && !coverImageUrl.trim()) {
          setPendingCoverFile(info.coverFile);
        }
      }
    } finally {
      setExtractingEpubMeta(false);
    }
  };

  const copyGiftLink = (giftId: string) => {
    const url = `${window.location.origin}/gift/${giftId}`;
    navigator.clipboard?.writeText(url);
    setCopiedId(giftId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredGifts = useMemo(() => {
    if (filterOccasion === 'all') return gifts;
    return gifts.filter((g) => g.occasion === filterOccasion);
  }, [gifts, filterOccasion]);

  const filteredUsers = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q)
    );
  }, [users, recipientSearch]);

  const bookUsageCount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const g of gifts) {
      if (g.libraryBookId) {
        counts[g.libraryBookId] = (counts[g.libraryBookId] || 0) + 1;
      }
    }
    return counts;
  }, [gifts]);

  const bookById = useMemo(() => {
    const map: Record<string, GiftBook> = {};
    for (const b of giftBooks) {
      map[b.id] = b;
    }
    return map;
  }, [giftBooks]);

  const incompatibleBooksCount = useMemo(
    () => giftBooks.filter((b) => b.appleCompatible === false).length,
    [giftBooks]
  );

  const uncheckedStorageBooksCount = useMemo(
    () =>
      giftBooks.filter(
        (b) => b.epubSourceType === 'storage' && b.appleCompatible === undefined
      ).length,
    [giftBooks]
  );

  const renderProcessingIndicatorIcon = (size = 13) => {
    if (usingClientEngine && clientCaps.hardwareAccelerated) {
      return (
        <span
          title={`Maskinvareakselerasjon aktiv (${clientCaps.gpuRenderer || 'WebGL GPU'}, ${clientCaps.hardwareThreads} tråder)`}
          className="inline-flex items-center text-emerald-600 dark:text-emerald-400 shrink-0"
        >
          <Zap size={size} />
        </span>
      );
    }
    if (usingClientEngine && !clientCaps.hardwareAccelerated) {
      return (
        <span
          title={`Lokal CPU-prosessering (${clientCaps.hardwareThreads} Web Worker-tråder) — GPU/WebGL-akselerasjon ikke aktiv`}
          className="inline-flex items-center text-amber-600 dark:text-amber-400 shrink-0"
        >
          <Cpu size={size} />
        </span>
      );
    }
    return (
      <span
        title="Standard: Skybasert prosessering"
        className="inline-flex items-center text-sky-600 dark:text-sky-400 shrink-0"
      >
        <Cloud size={size} />
      </span>
    );
  };

  const renderProcessingModeBar = (compact = false) => {
    const showGuidance =
      (clientSideProcessing && Boolean(clientCaps.unsupportedReason)) || Boolean(runtimeFallbackNotice);

    return (
      <div
        className={`rounded-2xl border border-ink/10 bg-surface/80 ${
          compact ? 'p-3 space-y-2' : 'p-3.5 sm:p-4 space-y-2.5'
        } text-xs`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              role="switch"
              aria-checked={clientSideProcessing}
              aria-label="Client-Side Processing"
              onClick={() => {
                setClientSideProcessing((prev) => !prev);
                setRuntimeFallbackNotice(null);
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                clientSideProcessing
                  ? 'bg-accent border-accent'
                  : 'bg-ink/15 border-ink/20'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                  clientSideProcessing ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
            <div className="min-w-0">
              <div className="font-semibold text-ink">Client-Side Processing</div>
              <div className="text-[11px] text-ink/55">
                {clientSideProcessing
                  ? 'Offload lydkonvertering til nettleseren (Web Workers / WebGL)'
                  : 'Deaktivert — lydkonvertering kjøres på skyserver'}
              </div>
            </div>
          </div>

          <div
            title={
              clientCaps.gpuRenderer
                ? `GPU: ${clientCaps.gpuRenderer} · ${clientCaps.hardwareThreads} CPU-tråder`
                : `${clientCaps.hardwareThreads} CPU-tråder tilgjengelig`
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
              usingClientEngine && clientCaps.hardwareAccelerated
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : usingClientEngine
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                : 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300'
            }`}
          >
            {renderProcessingIndicatorIcon(13)}
            <span>
              {usingClientEngine && clientCaps.hardwareAccelerated
                ? `Maskinvareakselerasjon aktiv · ${clientCaps.hardwareThreads} tråder`
                : usingClientEngine
                ? `CPU Web Workers (${clientCaps.hardwareThreads} tråder) · GPU av`
                : clientSideProcessing && !clientCaps.canRunClientSide
                ? 'Standard: Skybasert prosessering'
                : 'Skybasert prosessering'}
            </span>
          </div>
        </div>

        {showGuidance && (
          <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-[11px] space-y-1">
            {runtimeFallbackNotice && (
              <div className="font-medium">{runtimeFallbackNotice}</div>
            )}
            {clientSideProcessing && clientCaps.unsupportedReason && (
              <>
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle size={12} className="shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{clientCaps.unsupportedReason}</span>
                </div>
                {clientCaps.remediationSteps.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 opacity-90">
                    {clientCaps.remediationSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {workerPerfSnapshot && (
          <ConversionPerformanceMonitor
            snapshot={workerPerfSnapshot}
            onDismiss={() => setWorkerPerfSnapshot(null)}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-2">
        <div>
          <h2 className="text-3xl sm:text-4xl font-serif mb-1">Digitale gaver</h2>
          <p className="text-xs text-ink/55">
            Last opp en EPUB-lydbok én gang i biblioteket, og send den til én eller flere mottakere.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (isFormOpen) {
              resetForm();
              setIsFormOpen(false);
            } else {
              resetForm();
              setIsFormOpen(true);
            }
          }}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {isFormOpen ? <X size={15} /> : <Plus size={15} />}
          <span>{isFormOpen ? 'Lukk skjema' : 'Ny digital gave'}</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`p-4 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-current opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Create / Edit Gift Form */}
      {isFormOpen && (
        <form
          onSubmit={handleSaveGift}
          className="bg-surface border border-ink/10 rounded-3xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-ink/10 pb-4">
            <h3 className="text-xl font-serif font-semibold">
              {editingGift ? `Rediger gave: ${editingGift.title}` : 'Opprett ny gave'}
            </h3>
            <span className="text-xs text-ink/50">EPUB med Media Overlay</span>
          </div>

          {/* 1. EPUB Source Mode (Library / Upload once / External Link) */}
          <div className="space-y-3 p-4 rounded-2xl bg-paper border border-ink/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink/80 flex items-center gap-1.5">
                <Headphones size={14} className="text-accent" />
                <span>Lydbokfil (EPUB med Media Overlay)</span>
              </span>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-surface border border-ink/10">
                <button
                  type="button"
                  onClick={() => {
                    setBookSourceMode('library');
                    setPendingEpubFile(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    bookSourceMode === 'library' ? 'bg-accent text-white' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  <Library size={13} />
                  <span>Velg fra bibliotek ({giftBooks.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBookSourceMode('upload');
                    setEpubSourceType('storage');
                    setSelectedLibraryBookId('');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    bookSourceMode === 'upload' ? 'bg-accent text-white' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  <Upload size={13} />
                  <span>Last opp ny EPUB</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBookSourceMode('external');
                    setEpubSourceType('external');
                    setSelectedLibraryBookId('');
                    setPendingEpubFile(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    bookSourceMode === 'external' ? 'bg-accent text-white' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  <LinkIcon size={13} />
                  <span>Ekstern lenke</span>
                </button>
              </div>
            </div>

            {bookSourceMode === 'library' ? (
              giftBooks.length === 0 ? (
                <div className="p-4 rounded-xl bg-surface/60 border border-dashed border-ink/15 text-center space-y-2">
                  <p className="text-xs text-ink/65">
                    Du har ingen lagrede lydbøker i biblioteket ennå. Last opp en ny EPUB én gang, så dukker den opp her til neste gave!
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBookSourceMode('upload');
                      setEpubSourceType('storage');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload size={13} />
                    <span>Last opp første EPUB</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {giftBooks.map((book) => {
                      const isSelected = selectedLibraryBookId === book.id;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => applyLibraryBook(book)}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'border-accent bg-accent/10'
                              : 'border-ink/10 bg-surface hover:border-ink/25'
                          }`}
                        >
                          <BookCoverThumb
                            coverUrl={book.coverImageUrl}
                            title={book.title}
                            author={book.author}
                            className="w-11 aspect-[2/3]"
                            compact
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-ink truncate">{book.title}</div>
                            <div className="text-[11px] text-ink/60 truncate">{book.author}</div>
                            <div className="text-[11px] text-ink/45 truncate mt-0.5">
                              {book.fileName || (book.epubSourceType === 'external' ? 'Ekstern lenke' : 'EPUB')}
                              {book.fileSizeBytes ? ` · ${formatGiftFileSize(book.fileSizeBytes)}` : ''}
                            </div>
                            {book.appleCompatible === false && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 mt-1">
                                <AlertTriangle size={12} />
                                <span>Fungerer trolig ikke med Apple Books</span>
                              </div>
                            )}
                          </div>
                          {isSelected && <Check size={16} className="text-accent shrink-0 mt-1" />}
                        </button>
                      );
                    })}
                  </div>

                  {selectedLibraryBookId && bookById[selectedLibraryBookId]?.appleCompatible === false && (
                    <div className="space-y-2.5">
                      {renderProcessingModeBar(true)}
                      <div className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs space-y-2.5">
                        <div className="font-semibold flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle size={14} className="shrink-0" />
                            <span>Varsel: Denne EPUB-filen fungerer trolig ikke i Apple Books</span>
                          </span>
                          {bookById[selectedLibraryBookId].epubSourceType === 'storage' && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={
                                  convertingAppleBookId === selectedLibraryBookId ||
                                  checkingAppleBookId === selectedLibraryBookId
                                }
                                onClick={() => handleConvertLibraryBookForApple(bookById[selectedLibraryBookId])}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                {convertingAppleBookId === selectedLibraryBookId ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : usingClientEngine && clientCaps.hardwareAccelerated ? (
                                  <Zap size={12} />
                                ) : usingClientEngine ? (
                                  <Cpu size={12} />
                                ) : (
                                  <Cloud size={12} />
                                )}
                                <span>
                                  {convertingAppleBookId === selectedLibraryBookId
                                    ? 'Konverterer...'
                                    : usingClientEngine
                                    ? 'Konverter lokalt for Apple Books'
                                    : 'Konverter i skyen for Apple Books'}
                                </span>
                              </button>
                              {usingClientEngine && (
                                <button
                                  type="button"
                                  disabled={
                                    convertingAppleBookId === selectedLibraryBookId ||
                                    checkingAppleBookId === selectedLibraryBookId
                                  }
                                  onClick={() => handleConvertLibraryBookForApple(bookById[selectedLibraryBookId], 'server')}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-600/40 text-[11px] font-semibold hover:bg-amber-500/15 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                >
                                  <Cloud size={12} />
                                  <span>På server</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {convertingAppleBookId === selectedLibraryBookId && appleConversionProgress && (
                          <div className="text-[11px] font-medium opacity-90">
                            {appleConversionProgress}
                          </div>
                        )}
                        <ul className="list-disc pl-5 space-y-0.5 text-[11px] opacity-90">
                          {(bookById[selectedLibraryBookId].appleIssues || []).map((issue, idx) => (
                            <li key={idx}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : bookSourceMode === 'upload' ? (
              <div className="space-y-2">
                <label className="flex flex-col items-center justify-center p-5 rounded-xl border-2 border-dashed border-ink/15 hover:border-accent/50 bg-surface/50 cursor-pointer transition-colors text-center">
                  <Upload size={20} className="text-accent mb-1.5" />
                  <span className="text-xs font-semibold text-ink">
                    {pendingEpubFile
                      ? `${pendingEpubFile.name} (${formatGiftFileSize(pendingEpubFile.size)})`
                      : fileName && epubUrl
                      ? `Klar til gjenbruk: ${fileName} ${fileSizeBytes ? `(${formatGiftFileSize(fileSizeBytes)})` : ''} — klikk kun hvis du vil laste opp en annen`
                      : 'Velg .epub-fil fra enheten'}
                  </span>
                  <span className="text-[11px] text-ink/45 mt-0.5">
                    {extractingEpubMeta
                      ? 'Henter tittel, forfatter, bokcover og sjekker Apple Books-støtte...'
                      : 'Lagres i ditt gjenbrukbare lydbok-bibliotek (henter cover og sjekker Apple-kompatibilitet automatisk)'}
                  </span>
                  <input
                    type="file"
                    accept=".epub,application/epub+zip"
                    className="hidden"
                    onChange={(e) => handleEpubFilePicked(e.target.files?.[0] || null)}
                  />
                </label>

                {pendingAppleReport && !pendingAppleReport.compatible && (
                  <div className="space-y-2.5">
                    {renderProcessingModeBar(true)}
                    <div className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs space-y-2.5">
                      <div className="font-semibold flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle size={14} className="shrink-0" />
                          <span>Varsel: Denne EPUB-filen vil trolig ikke fungere med Apple Books</span>
                        </span>
                        {pendingEpubFile && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={convertingPendingApple || extractingEpubMeta}
                              onClick={() => handleConvertPendingEpubForApple()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              {convertingPendingApple ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : usingClientEngine && clientCaps.hardwareAccelerated ? (
                                <Zap size={12} />
                              ) : usingClientEngine ? (
                                <Cpu size={12} />
                              ) : (
                                <Cloud size={12} />
                              )}
                              <span>
                                {convertingPendingApple
                                  ? 'Konverterer...'
                                  : usingClientEngine
                                  ? 'Konverter lokalt for Apple Books'
                                  : 'Konverter i skyen for Apple Books'}
                              </span>
                            </button>
                            {usingClientEngine && (
                              <button
                                type="button"
                                disabled={convertingPendingApple || extractingEpubMeta}
                                onClick={() => handleConvertPendingEpubForApple('server')}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-600/40 text-[11px] font-semibold hover:bg-amber-500/15 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                <Cloud size={12} />
                                <span>På server</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5 text-[11px] opacity-90">
                        {pendingAppleReport.issues.map((issue, idx) => (
                          <li key={idx}>{issue}</li>
                        ))}
                      </ul>
                      {pendingEpubFile && (
                        <p className="text-[11px] opacity-80">
                          {convertingPendingApple && appleConversionProgress
                            ? appleConversionProgress
                            : 'Konverteringen oppgraderer til EPUB 3, gjør OGG/Opus/WAV/FLAC om til MP3 og legger til manglende varighetsmetadata.'}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {pendingAppleReport && pendingAppleReport.compatible && (
                  <div className="px-3.5 py-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="shrink-0" />
                    <span>EPUB3 Media Overlay godkjent for Apple Books (kompatibelt format og lydspor).</span>
                  </div>
                )}

                {uploadProgress !== null && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-ink/65">
                      <span>Laster opp EPUB til biblioteket...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="block text-[11px] font-semibold text-ink/65">Direkte nedlastingslenke (HTTPS)</span>
                    <input
                      type="url"
                      value={epubUrl}
                      onChange={(e) => setEpubUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="block text-[11px] font-semibold text-ink/65">Filnavn (valgfritt)</span>
                    <input
                      type="text"
                      value={fileName}
                      onChange={(e) => setFileName(e.target.value)}
                      placeholder="lydbok.epub"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
                    />
                  </label>
                </div>
                {!editingGift && (
                  <label className="inline-flex items-center gap-2 text-xs text-ink/75 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveExternalToLibrary}
                      onChange={(e) => setSaveExternalToLibrary(e.target.checked)}
                      className="rounded border-ink/25 text-accent focus:ring-accent"
                    />
                    <span>Lagre også lenken i lydbok-biblioteket for rask gjenbruk senere</span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* 2. Occasion Theme Switcher */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-ink/70">Anledning &amp; visuelt tema</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOccasion('christmas')}
                className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  occasion === 'christmas'
                    ? 'border-red-600 bg-red-600/10 text-ink'
                    : 'border-ink/10 bg-paper/60 text-ink/65 hover:border-ink/25'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-red-700 text-amber-200 flex items-center justify-center shrink-0">
                  <Snowflake size={18} />
                </div>
                <div>
                  <div className="text-sm font-semibold text-ink">Julegave (Christmas)</div>
                  <div className="text-xs text-ink/55">Snøvær, dyp rød &amp; gullsløyfe</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOccasion('birthday')}
                className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  occasion === 'birthday'
                    ? 'border-indigo-600 bg-indigo-600/10 text-ink'
                    : 'border-ink/10 bg-paper/60 text-ink/65 hover:border-ink/25'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-amber-200 flex items-center justify-center shrink-0">
                  <PartyPopper size={18} />
                </div>
                <div>
                  <div className="text-sm font-semibold text-ink">Bursdagsgave (Birthday)</div>
                  <div className="text-xs text-ink/55">Konfettiregn, festfarger &amp; gullbånd</div>
                </div>
              </button>
            </div>
          </div>

          {/* 3. Recipient(s) Picker */}
          <div className="space-y-3 p-4 rounded-2xl bg-paper border border-ink/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink/80 flex items-center gap-1.5">
                <Users size={14} className="text-accent" />
                <span>
                  {editingGift
                    ? 'Mottaker (Google-konto)'
                    : `Velg én eller flere mottakere (${selectedRecipientUids.length} valgt)`}
                </span>
              </span>

              {!editingGift && users.length > 1 && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedRecipientUids(users.map((u) => u.id))}
                    className="text-accent hover:underline font-medium cursor-pointer"
                  >
                    Velg alle
                  </button>
                  <span className="text-ink/30">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRecipientUids([]);
                      setRecipientNameOverride('');
                    }}
                    className="text-ink/55 hover:text-ink font-medium cursor-pointer"
                  >
                    Fjern valg
                  </button>
                </div>
              )}
            </div>

            {editingGift ? (
              <select
                value={selectedRecipientUids[0] || ''}
                onChange={(e) => toggleRecipientUid(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-xl bg-surface border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
              >
                <option value="">Velg bruker...</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName ? `${u.displayName} (${u.email})` : u.email}
                  </option>
                ))}
              </select>
            ) : (
              <>
                {users.length > 5 && (
                  <div className="relative">
                    <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
                    <input
                      type="text"
                      value={recipientSearch}
                      onChange={(e) => setRecipientSearch(e.target.value)}
                      placeholder="Søk etter navn eller e-post..."
                      className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-surface border border-ink/15 text-xs text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {filteredUsers.map((u) => {
                    const isChecked = selectedRecipientUids.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleRecipientUid(u.id)}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isChecked
                            ? 'border-accent bg-accent/10'
                            : 'border-ink/10 bg-surface hover:border-ink/25'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            isChecked
                              ? 'bg-accent border-accent text-white'
                              : 'border-ink/25 bg-paper'
                          }`}
                        >
                          {isChecked && <Check size={12} />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-ink truncate">
                            {u.displayName || u.email.split('@')[0]}
                          </div>
                          <div className="text-[11px] text-ink/55 truncate">{u.email}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {selectedRecipientUids.length <= 1 ? (
                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-ink/70">Mottakernavn på gavekortet</span>
                  <input
                    type="text"
                    required={selectedRecipientUids.length === 1}
                    value={recipientNameOverride}
                    onChange={(e) => setRecipientNameOverride(e.target.value)}
                    placeholder="F.eks. Ola Nordmann"
                    className="w-full px-4 py-2.5 rounded-xl bg-surface border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
                  />
                </label>
              ) : (
                <div className="flex items-center text-xs text-ink/60 bg-surface rounded-xl px-4 py-2.5 border border-ink/10">
                  Hver av de {selectedRecipientUids.length} valgte mottakerne får sitt eget personlige gavekort med sitt eget navn.
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-ink/70">Avsendernavn</span>
                <input
                  type="text"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Kianosh"
                  className="w-full px-4 py-2.5 rounded-xl bg-surface border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
                />
              </label>
            </div>
          </div>

          {/* 4. Book Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-semibold text-ink/70">Lydboktittel</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tittel på boken..."
                className="w-full px-4 py-2.5 rounded-xl bg-paper border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-ink/70">Forfatter</span>
              <input
                type="text"
                required
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Navn på forfatter"
                className="w-full px-4 py-2.5 rounded-xl bg-paper border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-ink/70">Innleser (valgfritt)</span>
              <input
                type="text"
                value={narrator}
                onChange={(e) => setNarrator(e.target.value)}
                placeholder="F.eks. Fullt ensemble / Navn"
                className="w-full px-4 py-2.5 rounded-xl bg-paper border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
              />
            </label>

            <div className="sm:col-span-2 space-y-1.5">
              <span className="block text-xs font-semibold text-ink/70">Omslagsbilde (valgfritt URL eller opplasting)</span>
              <div className="flex items-center gap-2.5">
                {(pendingCoverPreviewUrl || coverImageUrl.trim()) && (
                  <BookCoverThumb
                    coverUrl={pendingCoverPreviewUrl || coverImageUrl.trim()}
                    title={title || 'Omslag'}
                    author={author}
                    className="w-10 aspect-[2/3]"
                    compact
                  />
                )}
                <input
                  type="url"
                  value={coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  placeholder="https://... (eller last opp / hent automatisk fra EPUB)"
                  className="flex-1 px-4 py-2.5 rounded-xl bg-paper border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
                />
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-ink/15 bg-paper text-xs font-semibold text-ink hover:border-accent cursor-pointer whitespace-nowrap shrink-0">
                  <ImageIcon size={14} />
                  <span>{pendingCoverFile ? 'Valgt' : 'Bilde'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setPendingCoverFile(f);
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* 5. Personal Greeting */}
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-ink/70">Personlig hilsen</span>
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="God jul! Her er en lydbok jeg håper du vil like..."
              className="w-full px-4 py-3 rounded-xl bg-paper border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent resize-y"
            />
          </label>

          {/* 6. Optional Gift Password */}
          <div className="p-4 rounded-2xl bg-paper border border-ink/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink/80 flex items-center gap-1.5">
                <Lock size={14} className="text-accent" />
                <span>Ekstra gavepassord (valgfritt)</span>
              </span>
              {editingGift?.hasPassword && !clearExistingPassword && (
                <button
                  type="button"
                  onClick={() => setClearExistingPassword(true)}
                  className="text-xs text-red-600 hover:underline cursor-pointer"
                >
                  Fjern eksisterende passord
                </button>
              )}
            </div>
            <input
              type="text"
              value={passwordInput}
              onChange={(e) => {
                setPasswordInput(e.target.value);
                setClearExistingPassword(false);
              }}
              placeholder={
                editingGift?.hasPassword && !clearExistingPassword
                  ? 'Passord er aktivt — skriv nytt for å endre, eller la stå tomt for å beholde'
                  : 'La stå tomt hvis Google-innlogging alene er nok, eller skriv et hemmelig passord/kode'
              }
              className="w-full px-4 py-2.5 rounded-xl bg-surface border border-ink/15 text-sm text-ink focus:outline-none focus:border-accent"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setIsFormOpen(false);
              }}
              className="px-4 py-2.5 rounded-xl border border-ink/15 text-xs font-semibold text-ink/70 hover:text-ink cursor-pointer"
            >
              Avbryt
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>
                {editingGift
                  ? 'Lagre endringer'
                  : selectedRecipientUids.length > 1
                  ? `Send gave til ${selectedRecipientUids.length} mottakere`
                  : 'Opprett og send gave'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Main View Switcher + Occasion Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-ink/10">
          <button
            type="button"
            onClick={() => setActiveTab('gifts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'gifts'
                ? 'bg-paper text-ink shadow-sm'
                : 'text-ink/60 hover:text-ink'
            }`}
          >
            <Gift size={13} />
            <span>Sendte gaver ({gifts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'library'
                ? 'bg-paper text-ink shadow-sm'
                : 'text-ink/60 hover:text-ink'
            }`}
          >
            <Library size={13} />
            <span>Lydbok-bibliotek ({giftBooks.length})</span>
          </button>
        </div>

        {activeTab === 'gifts' && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-ink/10">
            {(
              [
                { id: 'all', label: 'Alle' },
                { id: 'christmas', label: 'Julegave' },
                { id: 'birthday', label: 'Bursdagsgave' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterOccasion(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filterOccasion === tab.id
                    ? 'bg-paper text-ink shadow-sm'
                    : 'text-ink/60 hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 size={28} className="animate-spin text-accent" />
        </div>
      ) : activeTab === 'library' ? (
        giftBooks.length === 0 ? (
          <div className="py-16 text-center rounded-3xl border border-dashed border-ink/15 bg-surface/40 space-y-2">
            <Library size={32} className="mx-auto text-ink/30" />
            <p className="text-sm font-medium text-ink/65">Lydbok-biblioteket er tomt ennå.</p>
            <p className="text-xs text-ink/45">
              Når du laster opp en EPUB via «Ny digital gave», lagres den automatisk her så du kan gi den til flere uten ny opplasting.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {renderProcessingModeBar(false)}
            {(incompatibleBooksCount > 0 || uncheckedStorageBooksCount > 0) && (
              <div
                className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  incompatibleBooksCount > 0
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                    : 'border-ink/10 bg-surface text-ink/80'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    size={16}
                    className={`shrink-0 mt-0.5 ${
                      incompatibleBooksCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-accent'
                    }`}
                  />
                  <div className="space-y-0.5">
                    {incompatibleBooksCount > 0 ? (
                      <div className="font-semibold">
                        {incompatibleBooksCount}{' '}
                        {incompatibleBooksCount === 1 ? 'lydbok' : 'lydbøker'} i biblioteket vil trolig ikke fungere med Apple Books
                      </div>
                    ) : (
                      <div className="font-semibold">
                        {uncheckedStorageBooksCount}{' '}
                        {uncheckedStorageBooksCount === 1 ? 'lydbok er' : 'lydbøker er'} ennå ikke kontrollert for Apple Books-støtte
                      </div>
                    )}
                    <div className="opacity-80">
                      {incompatibleBooksCount > 0
                        ? 'Se detaljene på hvert bokkort for å finne ut hva som mangler (f.eks. MP3/M4A-lyd, .smil Media Overlay eller EPUB 3).'
                        : 'Kjør en rask sjekk for å bekrefte at opplastede EPUB-filer fungerer på iPhone, iPad og Mac.'}
                    </div>
                  </div>
                </div>

                {uncheckedStorageBooksCount > 0 && (
                  <button
                    type="button"
                    disabled={checkingAllApple}
                    onClick={handleCheckAllUncheckedBooks}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-paper border border-ink/15 text-xs font-semibold text-ink hover:border-accent disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    {checkingAllApple ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <AlertTriangle size={13} />
                    )}
                    <span>
                      {checkingAllApple
                        ? 'Kontrollerer...'
                        : `Sjekk Apple-støtte (${uncheckedStorageBooksCount})`}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {giftBooks.map((book) => {
                const count = bookUsageCount[book.id] || 0;
                const isUpdatingThisCover = updatingCoverBookId === book.id;
                const isCheckingThisApple = checkingAppleBookId === book.id;
                const isConvertingThisApple = convertingAppleBookId === book.id;
                const hasAppleWarning = book.appleCompatible === false;
                const isAppleVerified = book.appleCompatible === true;

                return (
                  <div
                    key={book.id}
                    className={`bg-surface rounded-3xl p-5 flex flex-col gap-3.5 border ${
                      hasAppleWarning ? 'border-amber-500/45' : 'border-ink/10'
                    }`}
                  >
                    <div className="flex items-start gap-4 sm:gap-5">
                      <BookCoverThumb
                        coverUrl={book.coverImageUrl}
                        title={book.title}
                        author={book.author}
                        className="w-24 sm:w-28 aspect-[2/3]"
                      />

                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-3 self-stretch">
                        <div className="min-w-0 space-y-1">
                          <h4 className="text-lg sm:text-xl font-serif font-semibold text-ink leading-snug line-clamp-2">
                            {book.title}
                          </h4>
                          <div className="text-xs text-ink/70 font-medium truncate">
                            {book.author}
                            {book.narrator ? ` · Innleser: ${book.narrator}` : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-ink/55 pt-0.5">
                            {book.fileName && (
                              <span className="truncate max-w-[200px]">{book.fileName}</span>
                            )}
                            {book.fileSizeBytes ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{formatGiftFileSize(book.fileSizeBytes)}</span>
                              </>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-medium text-ink/75">
                              Gitt i {count} {count === 1 ? 'gave' : 'gaver'}
                            </span>
                            {isAppleVerified && (
                              <>
                                <span aria-hidden="true" className="text-ink/30">·</span>
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 size={12} />
                                  <span>Apple Books OK</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenWithBook(book)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-white text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                          >
                            <Gift size={14} />
                            <span>Gi til mottaker(e)</span>
                          </button>

                          <label
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 cursor-pointer whitespace-nowrap ${
                              isUpdatingThisCover ? 'opacity-50 pointer-events-none' : ''
                            }`}
                          >
                            {isUpdatingThisCover ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <ImageIcon size={13} />
                            )}
                            <span>{book.coverImageUrl ? 'Bytt cover' : 'Last opp cover'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUpdatingThisCover}
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadLibraryBookCover(book, f);
                                e.currentTarget.value = '';
                              }}
                            />
                          </label>

                          {!book.coverImageUrl && book.epubSourceType === 'storage' && (
                            <button
                              type="button"
                              disabled={isUpdatingThisCover}
                              onClick={() => handleExtractCoverFromLibraryBook(book)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              <Sparkles size={13} />
                              <span>Hent fra EPUB</span>
                            </button>
                          )}

                          {book.epubSourceType === 'storage' && book.appleCompatible === undefined && (
                            <button
                              type="button"
                              disabled={isCheckingThisApple || isConvertingThisApple || checkingAllApple}
                              onClick={() => handleCheckAppleForLibraryBook(book)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              {isCheckingThisApple ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <AlertTriangle size={13} />
                              )}
                              <span>Sjekk Apple-støtte</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteLibraryBook(book)}
                            aria-label="Slett bok fra bibliotek"
                            className="p-2 rounded-xl bg-paper border border-ink/10 text-red-600 hover:bg-red-500/10 cursor-pointer ml-auto"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {hasAppleWarning && (
                      <div className="p-3.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs space-y-2.5">
                        <div className="font-semibold flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
                            <span>Advarsel: Vil trolig ikke fungere med Apple Books</span>
                          </span>
                          {book.epubSourceType === 'storage' && (
                            <div className="flex flex-wrap items-center gap-2">
                              {renderProcessingIndicatorIcon(13)}
                              <button
                                type="button"
                                disabled={isConvertingThisApple || isCheckingThisApple || checkingAllApple}
                                onClick={() => handleConvertLibraryBookForApple(book)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                {isConvertingThisApple ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : usingClientEngine && clientCaps.hardwareAccelerated ? (
                                  <Zap size={12} />
                                ) : usingClientEngine ? (
                                  <Cpu size={12} />
                                ) : (
                                  <Cloud size={12} />
                                )}
                                <span>
                                  {isConvertingThisApple
                                    ? 'Konverterer...'
                                    : usingClientEngine
                                    ? 'Konverter lokalt for Apple Books'
                                    : 'Konverter i skyen for Apple Books'}
                                </span>
                              </button>
                              {usingClientEngine && (
                                <button
                                  type="button"
                                  disabled={isConvertingThisApple || isCheckingThisApple || checkingAllApple}
                                  onClick={() => handleConvertLibraryBookForApple(book, 'server')}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-600/40 text-[11px] font-semibold hover:bg-amber-500/15 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                >
                                  <Cloud size={12} />
                                  <span>På server</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isCheckingThisApple || isConvertingThisApple}
                                onClick={() => handleCheckAppleForLibraryBook(book)}
                                className="text-[11px] underline opacity-75 hover:opacity-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                {isCheckingThisApple ? 'Sjekker...' : 'Sjekk på nytt'}
                              </button>
                            </div>
                          )}
                        </div>
                        {isConvertingThisApple && appleConversionProgress && (
                          <div className="text-[11px] font-medium opacity-90">
                            {appleConversionProgress}
                          </div>
                        )}
                        {book.appleIssues && book.appleIssues.length > 0 && (
                          <ul className="list-disc pl-5 space-y-0.5 text-[11px] opacity-90">
                            {book.appleIssues.map((issue, idx) => (
                              <li key={idx}>{issue}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : filteredGifts.length === 0 ? (
        <div className="py-16 text-center rounded-3xl border border-dashed border-ink/15 bg-surface/40 space-y-2">
          <Gift size={32} className="mx-auto text-ink/30" />
          <p className="text-sm font-medium text-ink/65">Ingen digitale gaver opprettet ennå.</p>
          <p className="text-xs text-ink/45">
            Klikk «Ny digital gave» for å legge til en lydbok (EPUB) til en eller flere brukere.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredGifts.map((gift) => {
            const linkedBook = gift.libraryBookId ? bookById[gift.libraryBookId] : undefined;
            const hasAppleWarning = linkedBook?.appleCompatible === false;
            return (
            <div
              key={gift.id}
              className={`bg-surface rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 border ${
                hasAppleWarning ? 'border-amber-500/40' : 'border-ink/10'
              }`}
            >
              <div className="flex items-start gap-4 min-w-0">
                {gift.coverImageUrl ? (
                  <div className="relative shrink-0">
                    <BookCoverThumb
                      coverUrl={gift.coverImageUrl}
                      title={gift.title}
                      author={gift.author}
                      className="w-12 aspect-[2/3]"
                      compact
                    />
                    <div
                      className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center border border-surface shadow-sm ${
                        gift.occasion === 'christmas'
                          ? 'bg-red-700 text-amber-200'
                          : 'bg-indigo-600 text-amber-200'
                      }`}
                    >
                      {gift.occasion === 'christmas' ? <Snowflake size={10} /> : <PartyPopper size={10} />}
                    </div>
                  </div>
                ) : (
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      gift.occasion === 'christmas'
                        ? 'bg-red-700/15 text-red-700 dark:text-red-400'
                        : 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-400'
                    }`}
                  >
                    {gift.occasion === 'christmas' ? <Snowflake size={22} /> : <PartyPopper size={22} />}
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink/55">
                    <span className="font-semibold text-ink/80">Til: {gift.recipientName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gift.recipientEmail}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gift.occasion === 'christmas' ? 'Julegave' : 'Bursdagsgave'}</span>
                  </div>
                  <h4 className="text-xl font-serif font-semibold text-ink truncate">
                    {gift.title}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink/60">
                    <span className="inline-flex items-center gap-1">
                      <BookOpen size={12} />
                      <span>{gift.author}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      {gift.hasPassword ? <Lock size={12} /> : <Unlock size={12} />}
                      <span>{gift.hasPassword ? 'Passordbeskyttet' : 'Kun Google-innlogging'}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        gift.openedAt
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-amber-700 dark:text-amber-400 font-medium'
                      }
                    >
                      {gift.openedAt ? 'Åpnet av mottaker' : 'Ikke åpnet ennå'}
                    </span>
                  </div>
                  {hasAppleWarning && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 pt-0.5">
                      <AlertTriangle size={12} className="shrink-0" />
                      <span>Varsel: EPUB-filen fungerer trolig ikke med Apple Books</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleReuseFromGift(gift)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 cursor-pointer whitespace-nowrap"
                >
                  <Repeat size={14} />
                  <span>Gi til flere</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyGiftLink(gift.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 cursor-pointer whitespace-nowrap"
                >
                  {copiedId === gift.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  <span>{copiedId === gift.id ? 'Kopiert' : 'Kopier lenke'}</span>
                </button>
                <Link
                  to={`/gift/${gift.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 whitespace-nowrap"
                >
                  <ExternalLink size={14} />
                  <span>Forhåndsvis</span>
                </Link>
                <button
                  type="button"
                  onClick={() => handleEditGift(gift)}
                  aria-label="Rediger gave"
                  className="p-2 rounded-xl bg-paper border border-ink/10 text-ink/70 hover:text-ink hover:border-accent/50 cursor-pointer"
                >
                  <Edit2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteGift(gift)}
                  aria-label="Slett gave"
                  className="p-2 rounded-xl bg-paper border border-ink/10 text-red-600 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DigitalGiftsTab;
