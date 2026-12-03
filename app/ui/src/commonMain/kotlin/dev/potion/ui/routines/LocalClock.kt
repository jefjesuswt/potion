package dev.potion.ui.routines

/** Un instante en la hora de este dispositivo. [weekday]: 0 = domingo … 6 = sábado, como cron y el hub. */
data class LocalStamp(val year: Int, val month: Int, val day: Int, val hour: Int, val minute: Int, val weekday: Int, val epochDay: Long)

/** Epoch ms → fecha y hora locales. */
expect fun localStamp(epochMs: Long): LocalStamp

/** Fecha y hora locales → epoch ms; null si la fecha no existe. */
expect fun localEpochMs(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long?
