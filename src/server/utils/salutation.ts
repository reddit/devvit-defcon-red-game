/**
 * Salutation utility - provides appropriate address forms based on gender preference
 */

import { GenderPreference } from '../../shared/types/game';

/**
 * Get the appropriate salutation based on gender preference
 * @param genderPreference - User's gender preference (male, female, nonbinary)
 * @param formal - Whether to use formal address (true) or informal (false)
 * @returns The appropriate salutation string
 */
export function getSalutation(
  genderPreference: GenderPreference | undefined,
  formal: boolean
): string {
  // Default to male if not set
  const preference = genderPreference || 'male';

  if (formal) {
    switch (preference) {
      case 'male':
        return 'Mr. President';
      case 'female':
        return 'Madam President';
      case 'nonbinary':
        return 'President';
    }
  } else {
    // Informal address
    switch (preference) {
      case 'male':
        return 'Sir';
      case 'female':
        return 'Ma\'am';
      case 'nonbinary':
        return 'President'; // Use neutral form
    }
  }
}

/**
 * Get the display name for a gender preference
 */
export function getGenderDisplayName(preference: GenderPreference): string {
  switch (preference) {
    case 'male':
      return 'Male (Mr. President / Sir)';
    case 'female':
      return 'Female (Madam President / Ma\'am)';
    case 'nonbinary':
      return 'Non-binary (President)';
  }
}
