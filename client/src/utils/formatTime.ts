/**
 * Formats seconds into HH:MM:SS format
 * @param seconds - Total seconds to format
 * @returns Formatted string in HH:MM:SS format
 */
export const formatSeconds = (seconds: number): string => {
    // Handle edge cases - ensure non-negative
    if (isNaN(seconds) || seconds < 0) {
        seconds = 0;
    }

    // Handle very large numbers (cap at 99:59:59 = 359999 seconds)
    const maxSeconds = 99 * 3600 + 59 * 60 + 59;
    if (seconds > maxSeconds) {
        seconds = maxSeconds;
    }

    // Ensure integer
    seconds = Math.floor(seconds);

    // Calculate hours, minutes, and seconds
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    // Format with leading zeros
    const formattedHours = hours.toString().padStart(2, '0');
    const formattedMinutes = minutes.toString().padStart(2, '0');
    const formattedSeconds = secs.toString().padStart(2, '0');

    return `${formattedHours}:${formattedMinutes}:${formattedSeconds}`;
};

