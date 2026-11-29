export type GiftOccasion = 'christmas' | 'birthday';

export type EpubSourceType = 'storage' | 'external';

export interface GiftBook {
  id: string;
  title: string;
  author: string;
  narrator?: string;
  coverImageUrl?: string;
  epubSourceType: EpubSourceType;
  epubUrl: string;
  storagePath?: string;
  fileName?: string;
  fileSizeBytes?: number;
  appleCompatible?: boolean;
  appleIssues?: string[];
  appleCheckedAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface DigitalGift {
  id: string;
  libraryBookId?: string;
  recipientUid: string;
  recipientName: string;
  recipientEmail: string;
  occasion: GiftOccasion;
  title: string;
  author: string;
  narrator?: string;
  senderName: string;
  message: string;
  coverImageUrl?: string;
  epubSourceType: EpubSourceType;
  epubUrl: string;
  storagePath?: string;
  fileName?: string;
  fileSizeBytes?: number;
  hasPassword: boolean;
  passwordSalt?: string;
  passwordHash?: string;
  openedAt?: any;
  createdAt?: any;
  updatedAt?: any;
}
