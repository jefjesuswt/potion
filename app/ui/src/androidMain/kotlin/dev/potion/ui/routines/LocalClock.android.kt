package dev.potion.ui.routines

import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

actual fun localStamp(epochMs: Long): LocalStamp {
    val t = Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault())
    return LocalStamp(t.year, t.monthValue, t.dayOfMonth, t.hour, t.minute, t.dayOfWeek.value % 7, t.toLocalDate().toEpochDay())
}

actual fun localEpochMs(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long? = runCatching {
    LocalDateTime.of(year, month, day, hour, minute).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
}.getOrNull()
