package dev.potion.ui.components

import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Las pantallas usan los componentes compartidos (docs/features/componentes.md) y no los vuelven a dibujar
 * a mano. Lee el código de `commonMain` fuera de `components/` (donde viven) y de `theme/` (los tokens) y
 * falla si reaparece uno de estos patrones. Cada regla es precisa a propósito: solo casa con la forma
 * hecha a mano, no con usos legítimos. Si a un componente le falta algo, se le añade un parámetro.
 *
 * El test corre con el directorio del módulo `ui` como directorio de trabajo (lo pone Gradle).
 */
class ComponentRuleTest {
    private class Rule(val name: String, val pattern: Regex, val use: String)

    private val rules = listOf(
        // Los menús de Material dejan 48 dp hasta el borde y no tienen el aspecto de la app.
        Rule("DropdownMenu", Regex("""\bDropdownMenu(Item)?\("""), "ComposerMenu + MenuOption"),
        // Un campo de Material suelto, sin la etiqueta encima ni el tope de LabeledField.
        Rule("Material text field", Regex("""\b(Outlined)?TextField\("""), "LabeledField, SearchBox o PromptField"),
        // La hoja inferior abierta del todo y sobre surface es siempre la misma.
        Rule("ModalBottomSheet", Regex("""\bModalBottomSheet\("""), "PotionSheet"),
        // El botón de icono de Material (48 dp, sin los tamaños del contrato). RoundIconButton no casa.
        Rule("IconButton", Regex("""\bIconButton\("""), "IconAction"),
        // La burbuja oscura de lo que escribes tú.
        Rule("User bubble", Regex("""\bbubbleMe\b"""), "UserBubble"),
        // Un fondo de tono (ok/info/warn/err) pintado a mano: aviso o píldora.
        Rule("Tone background", Regex("""background\(\s*(c|Potion\.colors)\.(okBg|infoBg|warnBg|errBg)\b"""), "Banner, StatusPill o Tone.colors()"),
        // La tarjeta interior: a todo lo ancho, fondo de superficie con radio y padding (o clic) seguidos.
        Rule(
            "Inset card",
            Regex("""fillMaxWidth\(\)\.background\((c|Potion\.colors)\.surface\d?, PotionShapes\.\w+\)\.padding\(|fillMaxWidth\(\)\.clip\(PotionShapes\.\w+\)\.background\((c|Potion\.colors)\.surface\d?\)\.(padding|clickable)\("""),
            "InsetCard",
        ),
        // Una píldora de texto con el padding de StatusPill (10×4 o 8×2).
        Rule(
            "Pill",
            Regex("""background\([^)]*PotionShapes\.pill\)\.padding\(horizontal = (8|10)\.dp, vertical = (2|4)\.dp\)"""),
            "StatusPill(text, tone, size)",
        ),
        // La columna de lectura del chat y del debate.
        Rule("Reading width", Regex("""widthIn\(max = 760\.dp\)"""), "ReadingWidth"),
    )

    /**
     * Excepciones con motivo (archivo relativo a `ui/` y un trozo de la línea). Solo las que un componente
     * no puede cubrir sin cambiar lo que se ve.
     */
    private val allowed = listOf(
        // La etiqueta "git" va sobre la lista surface2 del explorador: una píldora Neutral (surface2) no se vería.
        "environment/FolderBrowserDialog.kt" to "Potion.colors.surface3, PotionShapes.pill",
    )

    private val root = File("src/commonMain/kotlin/dev/potion/ui")

    @Test
    fun screensUseTheSharedComponents() {
        assertTrue(root.isDirectory, "no encuentro ${root.absolutePath}: el test tiene que correr desde app/ui")
        val skip = setOf("components", "theme")
        val found = root.walkTopDown()
            .filter { it.isFile && it.extension == "kt" && it.relativeTo(root).invariantSeparatorsPath.substringBefore('/') !in skip }
            .flatMap { file -> violations(file) }
            .toList()
        if (found.isNotEmpty()) fail("Patrones hechos a mano (usa el componente):\n" + found.joinToString("\n"))
    }

    @Test
    fun everyRuleCatchesItsPattern() {
        // Que una regla mal escrita no deje pasar todo: cada una casa con un ejemplo y no con su componente.
        val samples = mapOf(
            "DropdownMenu" to ("DropdownMenu(open, { open = false }) {" to "ComposerMenu(open, { open = false }) {"),
            "Material text field" to ("OutlinedTextField(title, { title = it })" to "BasicTextField(value, onChange)"),
            "ModalBottomSheet" to ("ModalBottomSheet(onDismissRequest = onDismiss)" to "PotionSheet(onDismiss)"),
            "IconButton" to ("IconButton(onClose) { Icon(x, null) }" to "RoundIconButton(PotionIcons.Send, \"Send\", ::send)"),
            "User bubble" to ("background(c.bubbleMe, PotionShapes.lg)" to "UserBubble(text)"),
            "Tone background" to ("Modifier.background(c.errBg, PotionShapes.md)" to "Banner(Tone.Err, text = it)"),
            "Inset card" to ("Modifier.fillMaxWidth().background(c.surface2, PotionShapes.md).padding(12.dp)" to "InsetCard(color = c.surface2)"),
            "Pill" to ("Modifier.background(bg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp)" to "StatusPill(text, Tone.Ok, size = PillSize.Small)"),
            "Reading width" to ("Modifier.widthIn(max = 760.dp)" to "Modifier.widthIn(max = ReadingWidth)"),
        )
        rules.forEach { r ->
            val (bad, good) = samples.getValue(r.name)
            assertTrue(r.pattern.containsMatchIn(bad), "${r.name} no casa con «$bad»")
            assertTrue(!r.pattern.containsMatchIn(good), "${r.name} casa con «$good»")
        }
    }

    private fun violations(file: File): List<String> {
        val rel = file.relativeTo(root).invariantSeparatorsPath
        return file.readLines().withIndex().flatMap { (i, line) ->
            val code = line.trimStart()
            if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return@flatMap emptyList()
            rules.filter { r -> r.pattern.containsMatchIn(line) && allowed.none { (f, snippet) -> f == rel && snippet in line } }
                .map { r -> "$rel:${i + 1}: ${r.name} → ${r.use}\n    ${code.take(160)}" }
        }
    }
}
