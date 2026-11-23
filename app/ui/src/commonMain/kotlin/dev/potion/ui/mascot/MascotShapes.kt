package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset

/*
 * Shape catalogue, ported from SPEC.shapes in design/mascots/potion-mascots.js (generated, not hand-copied).
 * Every coordinate lives in the 100×100 viewBox, y grows downward.
 */

enum class MascotShapeGroup(val id: String) { Potion("potion"), Classic("classic") }

/** Eye pair placement: centre (x, y), centre-to-centre [gap] and [scale], before the size tier's eye boost. */
data class EyePlacement(val x: Float, val y: Float, val gap: Float, val scale: Float)

/** Attention ring circle (`waiting_permission`). */
data class HaloRing(val center: Offset, val radius: Float)

/** Glass highlight, drawn in the eye colour at alpha 0.3. */
sealed interface MascotShine {
    val d: String
    data class Stroke(override val d: String, val width: Float) : MascotShine
    data class Fill(override val d: String) : MascotShine
}

/**
 * One mascot silhouette. [body] is the nonzero-filled SVG path; [satellite] an optional part with its own bob;
 * [originY] the y of the squash pivot (x = 50); [emit] where "running" bubbles start; [cue] the centre of the
 * waiting dots / "!" badge / sparkles; [sweat] the centre of the error sweat drop.
 */
data class MascotShape(
    val id: String,
    val name: String,
    val group: MascotShapeGroup,
    val body: String,
    val satellite: String? = null,
    val originY: Float,
    val eyes: EyePlacement,
    val shine: MascotShine,
    val emit: Offset,
    val cue: Offset,
    val halo: HaloRing,
    val sweat: Offset,
)

object MascotShapes {
    const val DEFAULT_ID = "flask"

    val all: List<MascotShape> = listOf(
        MascotShape(
            id = "flask", name = "Flask", group = MascotShapeGroup.Potion,
            body = "M42 21H41.5A4.5 4.5 0 0 1 37 16.5A4.5 4.5 0 0 1 41.5 12H58.5A4.5 4.5 0 0 1 63 16.5A4.5 4.5 0 0 1 58.5 21H58V30Q58 33.5 60 34.7A30 30 0 1 1 40 34.7Q42 33.5 42 30Z",
            originY = 93f, eyes = EyePlacement(50f, 66f, gap = 18f, scale = 1f),
            shine = MascotShine.Stroke("M27.5 61A23 23 0 0 1 34 46", width = 5f),
            emit = Offset(50f, 10f), cue = Offset(81f, 22f), halo = HaloRing(Offset(50f, 58f), radius = 45f), sweat = Offset(69f, 50f),
        ),
        MascotShape(
            id = "drop", name = "Drop", group = MascotShapeGroup.Potion,
            body = "M47.6 10.2Q50 6 52.4 10.2C61 24 80 41 80 63A30 30 0 0 1 20 63C20 41 39 24 47.6 10.2Z",
            originY = 93f, eyes = EyePlacement(50f, 66f, gap = 18f, scale = 1f),
            shine = MascotShine.Stroke("M27 63A23 23 0 0 1 32 48", width = 5f),
            emit = Offset(50f, 6f), cue = Offset(80f, 22f), halo = HaloRing(Offset(50f, 56f), radius = 45f), sweat = Offset(68f, 52f),
        ),
        MascotShape(
            id = "vial", name = "Vial", group = MascotShapeGroup.Potion,
            body = "M32 26H31.5A5 5 0 0 1 26.5 21V19A5 5 0 0 1 31.5 14H68.5A5 5 0 0 1 73.5 19V21A5 5 0 0 1 68.5 26H68V72A18 18 0 0 1 32 72Z",
            originY = 90f, eyes = EyePlacement(50f, 60f, gap = 15f, scale = 0.95f),
            shine = MascotShine.Stroke("M39 34V47", width = 4.5f),
            emit = Offset(50f, 12f), cue = Offset(85f, 34f), halo = HaloRing(Offset(50f, 52f), radius = 45f), sweat = Offset(61f, 44f),
        ),
        MascotShape(
            id = "bubbles", name = "Bubbles", group = MascotShapeGroup.Potion,
            body = "M46 26A33 33 0 1 1 46 92A33 33 0 1 1 46 26Z",
            satellite = "M81 9A11.5 11.5 0 1 1 81 32A11.5 11.5 0 1 1 81 9Z",
            originY = 92f, eyes = EyePlacement(46f, 62f, gap = 18f, scale = 1f),
            shine = MascotShine.Stroke("M23.5 58A23 23 0 0 1 30 43", width = 5f),
            emit = Offset(81f, 6f), cue = Offset(16f, 18f), halo = HaloRing(Offset(50f, 56f), radius = 46f), sweat = Offset(66f, 46f),
        ),
        MascotShape(
            id = "slime", name = "Slime", group = MascotShapeGroup.Potion,
            body = "M50 14C72 14 88 32 88 58C88 72 84 80 76 80C70 80 68 82 67 86C66 92 62 95 58.5 95C55 95 52 92 52 87C52 83 49 81 45 81C41 81 39 83 37 86C35.5 88.5 33 89.5 31 89.5C28 89.5 26 87 26 84C26 81 24 80 21 79C15 76 12 68 12 58C12 32 28 14 50 14Z",
            originY = 88f, eyes = EyePlacement(50f, 54f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M23 48A28 28 0 0 1 31 32", width = 5f),
            emit = Offset(50f, 12f), cue = Offset(84f, 18f), halo = HaloRing(Offset(50f, 54f), radius = 46f), sweat = Offset(70f, 40f),
        ),
        MascotShape(
            id = "gem", name = "Gem", group = MascotShapeGroup.Potion,
            body = "M25.52 21.38Q30 16 37 16L63 16Q70 16 74.48 21.38L85.52 34.62Q90 40 85.73 45.55L55.49 84.87Q50 92 44.51 84.87L14.27 45.55Q10 40 14.48 34.62Z",
            originY = 90f, eyes = EyePlacement(50f, 46f, gap = 17f, scale = 1f),
            shine = MascotShine.Stroke("M23 36L30.5 27", width = 5f),
            emit = Offset(50f, 13f), cue = Offset(85f, 14f), halo = HaloRing(Offset(50f, 52f), radius = 46f), sweat = Offset(68f, 32f),
        ),
        MascotShape(
            id = "cauldron", name = "Cauldron", group = MascotShapeGroup.Potion,
            body = "M17 40H83C83 67 70 86 50 86C30 86 17 67 17 40Z M17 30H83A7 7 0 0 1 83 44H17A7 7 0 0 1 17 30Z M30 78H34A4 4 0 0 1 38 82V88A4 4 0 0 1 34 92H30A4 4 0 0 1 26 88V82A4 4 0 0 1 30 78Z M66 78H70A4 4 0 0 1 74 82V88A4 4 0 0 1 70 92H66A4 4 0 0 1 62 88V82A4 4 0 0 1 66 78Z",
            originY = 92f, eyes = EyePlacement(50f, 61f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M25.5 53Q27 64 33 72", width = 5f),
            emit = Offset(50f, 27f), cue = Offset(86f, 18f), halo = HaloRing(Offset(50f, 60f), radius = 46f), sweat = Offset(70f, 52f),
        ),
        MascotShape(
            id = "shroom", name = "Shroom", group = MascotShapeGroup.Potion,
            body = "M14 56C8 56 7.5 49 10 44C17 27 32 14 50 14C68 14 83 27 90 44C92.5 49 92 56 86 56Z M37 50H63C68 50 70 55 70 61V79C70 87 64 92 56 92H44C36 92 30 87 30 79V61C30 55 32 50 37 50Z",
            originY = 92f, eyes = EyePlacement(50f, 70f, gap = 14.5f, scale = 0.88f),
            shine = MascotShine.Fill("M27.5 37A4.5 4.5 0 1 0 36.5 37A4.5 4.5 0 1 0 27.5 37Z M45 25A3.5 3.5 0 1 0 52 25A3.5 3.5 0 1 0 45 25Z M64 34A3 3 0 1 0 70 34A3 3 0 1 0 64 34Z"),
            emit = Offset(50f, 11f), cue = Offset(86f, 18f), halo = HaloRing(Offset(50f, 54f), radius = 46f), sweat = Offset(63f, 62f),
        ),
        MascotShape(
            id = "circle", name = "Circle", group = MascotShapeGroup.Classic,
            body = "M12 54A38 38 0 1 1 88 54A38 38 0 1 1 12 54Z",
            originY = 92f, eyes = EyePlacement(50f, 57f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M21.5 51.5A29 29 0 0 1 29.7 32.4", width = 5f),
            emit = Offset(50f, 12f), cue = Offset(84f, 18f), halo = HaloRing(Offset(50f, 54f), radius = 46f), sweat = Offset(70f, 40f),
        ),
        MascotShape(
            id = "square", name = "Square", group = MascotShapeGroup.Classic,
            body = "M32 20H68A18 18 0 0 1 86 38V74A18 18 0 0 1 68 92H32A18 18 0 0 1 14 74V38A18 18 0 0 1 32 20Z",
            originY = 92f, eyes = EyePlacement(50f, 59f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M24.5 52V42A12 12 0 0 1 32 31", width = 5f),
            emit = Offset(50f, 16f), cue = Offset(86f, 16f), halo = HaloRing(Offset(50f, 56f), radius = 47f), sweat = Offset(72f, 40f),
        ),
        MascotShape(
            id = "triangle", name = "Triangle", group = MascotShapeGroup.Classic,
            body = "M43.71 21.38Q50 10 56.29 21.38L86.68 76.37Q92 86 81 86L19 86Q8 86 13.32 76.37Z",
            originY = 86f, eyes = EyePlacement(50f, 64f, gap = 16f, scale = 0.95f),
            shine = MascotShine.Stroke("M31 61L40 45", width = 5f),
            emit = Offset(50f, 11f), cue = Offset(80f, 24f), halo = HaloRing(Offset(50f, 58f), radius = 46f), sweat = Offset(60f, 48f),
        ),
        MascotShape(
            id = "hexagon", name = "Hexagon", group = MascotShapeGroup.Classic,
            body = "M43.07 15Q50 11 56.93 15L78.58 27.5Q85.51 31.5 85.51 39.5L85.51 64.5Q85.51 72.5 78.58 76.5L56.93 89Q50 93 43.07 89L21.42 76.5Q14.49 72.5 14.49 64.5L14.49 39.5Q14.49 31.5 21.42 27.5Z",
            originY = 91f, eyes = EyePlacement(50f, 56f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M23 54V42", width = 5f),
            emit = Offset(50f, 10f), cue = Offset(85f, 16f), halo = HaloRing(Offset(50f, 52f), radius = 46f), sweat = Offset(70f, 40f),
        ),
        MascotShape(
            id = "pill", name = "Pill", group = MascotShapeGroup.Classic,
            body = "M32 30H68A24 24 0 0 1 68 78H32A24 24 0 0 1 32 30Z",
            originY = 78f, eyes = EyePlacement(50f, 55f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M18.5 52A15 15 0 0 1 26 40", width = 5f),
            emit = Offset(50f, 26f), cue = Offset(86f, 24f), halo = HaloRing(Offset(50f, 54f), radius = 46f), sweat = Offset(68f, 44f),
        ),
        MascotShape(
            id = "star", name = "Star", group = MascotShapeGroup.Classic,
            body = "M46.14 17.01Q50 10 53.86 17.01L62.66 32.96Q64.11 35.58 67.05 36.15L84.94 39.59Q92.8 41.09 87.33 46.93L74.88 60.23Q72.83 62.42 73.2 65.39L75.46 83.47Q76.45 91.41 69.21 88.01L52.72 80.27Q50 79 47.28 80.27L30.79 88.01Q23.55 91.41 24.54 83.47L26.8 65.39Q27.17 62.42 25.12 60.23L12.67 46.93Q7.2 41.09 15.06 39.59L32.95 36.15Q35.89 35.58 37.34 32.96Z",
            originY = 89f, eyes = EyePlacement(50f, 58f, gap = 15f, scale = 0.9f),
            shine = MascotShine.Stroke("M45.5 24L41.5 31.5", width = 4.5f),
            emit = Offset(50f, 8f), cue = Offset(84f, 16f), halo = HaloRing(Offset(50f, 54f), radius = 46f), sweat = Offset(61f, 46f),
        ),
        MascotShape(
            id = "cloud", name = "Cloud", group = MascotShapeGroup.Classic,
            body = "M28 50H72A18 18 0 0 1 72 86H28A18 18 0 0 1 28 50Z M14 50A20 20 0 1 1 54 50A20 20 0 1 1 14 50Z M37 42A25 25 0 1 1 87 42A25 25 0 1 1 37 42Z",
            originY = 86f, eyes = EyePlacement(50f, 64f, gap = 19f, scale = 1f),
            shine = MascotShine.Stroke("M20 50A14 14 0 0 1 27 38", width = 5f),
            emit = Offset(62f, 13f), cue = Offset(88f, 20f), halo = HaloRing(Offset(50f, 52f), radius = 46f), sweat = Offset(76f, 56f),
        ),
        MascotShape(
            id = "rhombus", name = "Rhombus", group = MascotShapeGroup.Classic,
            body = "M42.22 15.78Q50 8 57.78 15.78L84.22 42.22Q92 50 84.22 57.78L57.78 84.22Q50 92 42.22 84.22L15.78 57.78Q8 50 15.78 42.22Z",
            originY = 88f, eyes = EyePlacement(50f, 54f, gap = 17f, scale = 1f),
            shine = MascotShine.Stroke("M21 44L30 35", width = 5f),
            emit = Offset(50f, 7f), cue = Offset(82f, 18f), halo = HaloRing(Offset(50f, 50f), radius = 46f), sweat = Offset(64f, 40f),
        ),
    )

    private val byId = all.associateBy { it.id }

    val potion: List<MascotShape> get() = all.filter { it.group == MascotShapeGroup.Potion }
    val classic: List<MascotShape> get() = all.filter { it.group == MascotShapeGroup.Classic }

    /** Like the web engine: an unknown id falls back to the default shape. */
    fun byId(id: String): MascotShape = byId[id] ?: byId.getValue(DEFAULT_ID)
}
