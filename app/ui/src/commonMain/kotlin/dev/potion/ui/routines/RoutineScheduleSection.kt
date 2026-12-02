package dev.potion.ui.routines

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.LabeledField
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.components.SegmentStyle
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.monoFamily

/** Una sección del editor: título apagado y contenido, en una tarjeta. */
@Composable
internal fun EditorSection(title: String, tag: String, content: @Composable ColumnScope.() -> Unit) {
    val c = Potion.colors
    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier.fillMaxWidth().testTag(tag).clip(shape).background(c.surface2).border(1.dp, c.border, shape).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, style = MaterialTheme.typography.labelMedium, color = c.muted)
        content()
    }
}

/** Schedule: tipo, sus campos, la descripción en vivo (con su cron) y la zona horaria. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ScheduleSection(f: RoutineFields, now: Long, onChange: (RoutineFields) -> Unit) {
    val c = Potion.colors
    EditorSection("Schedule", "routine_schedule_editor") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            ScheduleKind.entries.forEach { k ->
                SegmentChip(k.label, f.kind == k, Modifier.testTag(k.tag), style = SegmentStyle.Outline) { onChange(f.copy(kind = k)) }
            }
        }
        when (f.kind) {
            ScheduleKind.Daily, ScheduleKind.Weekly -> {
                if (f.kind == ScheduleKind.Weekly) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        WeekDays.forEachIndexed { i, label ->
                            SegmentChip(label, f.dayOfWeek == i, Modifier.testTag("routine_day_$i"), style = SegmentStyle.Soft) {
                                onChange(f.copy(dayOfWeek = i))
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LabeledField("Hour", f.hour, number = true, modifier = Modifier.width(96.dp), fieldModifier = Modifier.testTag("routine_hour")) {
                        onChange(f.copy(hour = it))
                    }
                    LabeledField("Minute", f.minute, number = true, modifier = Modifier.width(96.dp), fieldModifier = Modifier.testTag("routine_minute")) {
                        onChange(f.copy(minute = it))
                    }
                }
            }
            ScheduleKind.Interval -> LabeledField(
                "Every N minutes", f.every, number = true, modifier = Modifier.width(180.dp), fieldModifier = Modifier.testTag("routine_every"),
            ) { onChange(f.copy(every = it)) }
            ScheduleKind.Cron -> Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                LabeledField(
                    "Cron expression (minute hour day month weekday)", f.cron, placeholder = DEFAULT_CRON,
                    fieldModifier = Modifier.testTag("routine_cron"), textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()),
                ) { onChange(f.copy(cron = it)) }
                Text("The hub checks it when you save.", style = MaterialTheme.typography.bodySmall, color = c.muted)
            }
            ScheduleKind.Once -> LabeledField(
                "Date and time (YYYY-MM-DD HH:MM)", f.once, placeholder = "2026-12-04 10:00", fieldModifier = Modifier.testTag("routine_once"),
            ) { onChange(f.copy(once = it)) }
        }
        val preview = f.preview(now)
        Column(
            Modifier.fillMaxWidth().testTag("routine_schedule_preview").clip(RoundedCornerShape(8.dp)).background(c.surface3).padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(describeSchedule(preview), style = MaterialTheme.typography.bodyMedium)
            cronOf(preview)?.let { Text(it, style = MaterialTheme.typography.bodySmall, fontFamily = monoFamily(), color = c.muted) }
        }
        LabeledField(
            "Time zone (empty = the hub's)", f.timezone, placeholder = "Hub's time zone", fieldModifier = Modifier.testTag("routine_timezone"),
        ) { onChange(f.copy(timezone = it)) }
    }
}
