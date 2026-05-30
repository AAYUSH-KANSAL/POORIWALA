/**
 * Validation and Sanitization Utilities for PooriWala Auth Flow
 */

// Basic email regex that matches standard RFC 5322 structure
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// General name regex allowing letters, spaces, hyphens, and single quotes (e.g., O'Connor)
const NAME_REGEX = /^[a-zA-Z\s'-]+$/;

// General phone regex to extract clean digits (e.g. 10 digits)
const PHONE_DIGITS_REGEX = /^\d{10}$/;

/**
 * Sanitizes input text by removing potentially dangerous HTML/script characters
 * to guard against XSS or injection vectors.
 */
export const sanitizeText = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/<[^>]*>/g, '') // Strip HTML tags
    .replace(/[&<>"'/`]/g, (match) => {
      const escapeMap: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#x27;',
        '/': '&#x2F;',
        '`': '&#x60;'
      };
      return escapeMap[match] || match;
    })
    .trim();
};

/**
 * Validates a user's full name.
 */
export const validateFullName = (name: string): { isValid: boolean; error?: string } => {
  const sanitized = name.trim();
  if (!sanitized) {
    return { isValid: false, error: 'Full name is required.' };
  }
  if (sanitized.length < 2) {
    return { isValid: false, error: 'Full name must be at least 2 characters.' };
  }
  if (sanitized.length > 50) {
    return { isValid: false, error: 'Full name cannot exceed 50 characters.' };
  }
  if (!NAME_REGEX.test(sanitized)) {
    return { isValid: false, error: 'Full name can only contain letters, spaces, hyphens, and apostrophes.' };
  }
  return { isValid: true };
};

/**
 * Validates an email address.
 */
export const validateEmail = (email: string): { isValid: boolean; error?: string } => {
  const sanitized = email.trim();
  if (!sanitized) {
    return { isValid: false, error: 'Email address is required.' };
  }
  if (sanitized.length > 254) {
    return { isValid: false, error: 'Email cannot exceed 254 characters.' };
  }
  if (!EMAIL_REGEX.test(sanitized)) {
    return { isValid: false, error: 'Please enter a valid email address.' };
  }
  return { isValid: true };
};

/**
 * Validates a mobile number.
 */
export const validatePhone = (phone: string): { isValid: boolean; error?: string } => {
  // Extract only digits
  const cleanPhone = phone.replace(/\D/g, '');
  
  if (!phone.trim()) {
    return { isValid: false, error: 'Mobile number is required.' };
  }
  
  // Handle Indian phone format with country code prefix (e.g. 91xxxxxxxxxx)
  let targetDigits = cleanPhone;
  if (cleanPhone.startsWith('91') && cleanPhone.length === 12) {
    targetDigits = cleanPhone.slice(2);
  }
  
  if (!PHONE_DIGITS_REGEX.test(targetDigits)) {
    return { isValid: false, error: 'Please enter a valid 10-digit mobile number.' };
  }
  
  return { isValid: true };
};

/**
 * Validates a password against strong criteria:
 * - Minimum 8 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one digit
 * - At least one special character
 */
export const validatePassword = (password: string): { isValid: boolean; error?: string } => {
  if (!password) {
    return { isValid: false, error: 'Password is required.' };
  }
  if (password.length < 8) {
    return { isValid: false, error: 'Password must be at least 8 characters.' };
  }
  if (password.length > 72) {
    // Bcrypt max length is typically 72 chars
    return { isValid: false, error: 'Password cannot exceed 72 characters.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { isValid: false, error: 'Password must contain at least one uppercase letter (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { isValid: false, error: 'Password must contain at least one lowercase letter (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { isValid: false, error: 'Password must contain at least one number (0-9).' };
  }
  // Matches any character that is not a letter or number
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { isValid: false, error: 'Password must contain at least one special character.' };
  }
  return { isValid: true };
};

/**
 * Detects if the input string looks like a phone number.
 */
export const isPhoneInput = (input: string): boolean => {
  const clean = input.replace(/\D/g, '');
  return clean.length >= 10 && /^[+\d\s-()]+$/.test(input.trim());
};

