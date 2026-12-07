from pathlib import Path
import docx
from docx.shared import Inches, Pt, Mm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls
import win32com.client

PAPER_DIR = Path(r'c:\Users\user\Desktop\OceanSimulation\paper')
FIG_DIR = PAPER_DIR / 'figures'
DOCX_PATH = PAPER_DIR / 'Ocean_Simulation_Research_Paper.docx'
PDF_PATH = PAPER_DIR / 'Ocean_Simulation_Research_Paper.pdf'

BLACK = RGBColor(0x00, 0x00, 0x00)


def set_run_font(run, size_pt=11, bold=False, italic=False, subscript=False, superscript=False):
    run.font.name = 'Times New Roman'
    run.font.size = Pt(size_pt)
    run.font.color.rgb = BLACK
    run.bold = bold
    run.italic = italic
    run.font.subscript = subscript
    run.font.superscript = superscript
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.find(qn('w:rFonts'))
    if rFonts is None:
        rFonts = OxmlElement('w:rFonts')
        rPr.insert(0, rFonts)
    rFonts.set(qn('w:ascii'), 'Times New Roman')
    rFonts.set(qn('w:hAnsi'), 'Times New Roman')
    rFonts.set(qn('w:cs'), 'Times New Roman')
    rFonts.set(qn('w:eastAsia'), 'Times New Roman')


def add_rich_runs(p, segments, size_pt=11, base_bold=False, base_italic=False):
    """
    Adds mixed formatted inline runs from a list of tuples or strings:
      'plain text'
      ('b', 'bold')
      ('i', 'italic')
      ('bi', 'bold italic')
      ('sub', 'subscript')
      ('sup', 'superscript')
      ('isub', 'italic subscript')
    """
    for seg in segments:
        if isinstance(seg, str):
            r = p.add_run(seg)
            set_run_font(r, size_pt=size_pt, bold=base_bold, italic=base_italic)
        else:
            mode, txt = seg
            b = base_bold or ('b' in mode)
            it = base_italic or ('i' in mode)
            sub = 'sub' in mode
            sup = 'sup' in mode
            r = p.add_run(txt)
            set_run_font(r, size_pt=size_pt, bold=b, italic=it, subscript=sub, superscript=sup)


def add_body(doc, segments, space_after=2.5, space_before=0, align=WD_ALIGN_PARAGRAPH.JUSTIFY, size_pt=11):
    p = doc.add_paragraph()
    p.alignment = align
    pf = p.paragraph_format
    pf.space_before = Pt(space_before)
    pf.space_after = Pt(space_after)
    pf.line_spacing = 1.03
    if isinstance(segments, str):
        segments = [segments]
    add_rich_runs(p, segments, size_pt=size_pt)
    return p


def add_bullet(doc, segments, size_pt=11):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    pf = p.paragraph_format
    pf.left_indent = Inches(0.24)
    pf.first_line_indent = Inches(-0.14)
    pf.space_before = Pt(0)
    pf.space_after = Pt(2.0)
    pf.line_spacing = 1.03
    if isinstance(segments, str):
        segments = [segments]
    add_rich_runs(p, ['•  '] + segments, size_pt=size_pt)
    return p


def add_section_heading(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    pf = p.paragraph_format
    pf.space_before = Pt(6.5)
    pf.space_after = Pt(2)
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size_pt=12, bold=True)
    return p


def add_subsection_heading(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    pf = p.paragraph_format
    pf.space_before = Pt(5)
    pf.space_after = Pt(1.5)
    pf.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size_pt=11, bold=True)
    return p


def set_cell_borders(cell, top=None, bottom=None, left=None, right=None):
    tcPr = cell._tc.get_or_add_tcPr()
    tcBorders = tcPr.find(qn('w:tcBorders'))
    if tcBorders is not None:
        tcPr.remove(tcBorders)
    tcBorders = OxmlElement('w:tcBorders')
    for edge, spec in (('top', top), ('bottom', bottom), ('left', left), ('right', right)):
        el = OxmlElement(f'w:{edge}')
        if spec is None:
            el.set(qn('w:val'), 'none')
        else:
            el.set(qn('w:val'), 'single')
            el.set(qn('w:sz'), str(spec))
            el.set(qn('w:space'), '0')
            el.set(qn('w:color'), '000000')
        tcBorders.append(el)
    tcPr.append(tcBorders)


def set_cell_margins(cell, top=60, bottom=60, left=90, right=90):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement('w:tcMar')
    for m, val in (('top', top), ('bottom', bottom), ('left', left), ('right', right)):
        node = OxmlElement(f'w:{m}')
        node.set(qn('w:w'), str(val))
        node.set(qn('w:type'), 'dxa')
        tcMar.append(node)
    tcPr.append(tcMar)


def add_equation(doc, eq_segments, eq_num):
    """Places a centered Times New Roman display equation with right-aligned number (N)."""
    tbl = doc.add_table(rows=1, cols=2)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False

    # Total printable width on A4 (210mm) minus 2*25.4mm margins = 159.2mm (~6.27 in)
    w_eq = Inches(5.45)
    w_num = Inches(0.75)

    tr = tbl.rows[0]
    trPr = tr._tr.get_or_add_trPr()
    trPr.append(OxmlElement('w:cantSplit'))

    c0, c1 = tr.cells[0], tr.cells[1]
    c0.width = w_eq
    c1.width = w_num
    c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    set_cell_borders(c0)
    set_cell_borders(c1)
    set_cell_margins(c0, top=18, bottom=18, left=30, right=30)
    set_cell_margins(c1, top=18, bottom=18, left=30, right=0)

    p0 = c0.paragraphs[0]
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.space_before = Pt(1)
    p0.paragraph_format.space_after = Pt(1)
    add_rich_runs(p0, eq_segments, size_pt=11)

    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.space_before = Pt(1)
    p1.paragraph_format.space_after = Pt(1)
    r_num = p1.add_run(f'({eq_num})')
    set_run_font(r_num, size_pt=11)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(0)
    sp.paragraph_format.line_spacing = 1.0
    r_sp = sp.add_run(' ')
    set_run_font(r_sp, size_pt=2)


def add_academic_table(doc, caption_text, headers, rows, col_widths_in, col_aligns=None):
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.LEFT
    cap.paragraph_format.space_before = Pt(3)
    cap.paragraph_format.space_after = Pt(1.5)
    cap.paragraph_format.keep_with_next = True
    add_rich_runs(cap, caption_text, size_pt=9.5)

    tbl = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False

    # Header row
    hdr_row = tbl.rows[0]
    hdr_trPr = hdr_row._tr.get_or_add_trPr()
    hdr_trPr.append(OxmlElement('w:tblHeader'))
    hdr_trPr.append(OxmlElement('w:cantSplit'))

    for j, h_text in enumerate(headers):
        cell = hdr_row.cells[j]
        cell.width = Inches(col_widths_in[j])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_borders(cell, top=8, bottom=6, left=None, right=None)
        set_cell_margins(cell, top=22, bottom=22, left=60, right=60)
        p = cell.paragraphs[0]
        p.alignment = col_aligns[j] if col_aligns else WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(h_text)
        set_run_font(r, size_pt=9, bold=True)

    # Data rows
    for i, row_data in enumerate(rows):
        row = tbl.rows[i + 1]
        trPr = row._tr.get_or_add_trPr()
        trPr.append(OxmlElement('w:cantSplit'))
        is_last = (i == len(rows) - 1)
        for j, val in enumerate(row_data):
            cell = row.cells[j]
            cell.width = Inches(col_widths_in[j])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            set_cell_borders(cell, top=None, bottom=(8 if is_last else None), left=None, right=None)
            set_cell_margins(cell, top=18, bottom=18, left=60, right=60)
            p = cell.paragraphs[0]
            p.alignment = col_aligns[j] if col_aligns else WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            if not is_last and len(rows) <= 8:
                p.paragraph_format.keep_with_next = True
            if isinstance(val, list):
                add_rich_runs(p, val, size_pt=9)
            else:
                r = p.add_run(str(val))
                set_run_font(r, size_pt=9)

    after = doc.add_paragraph()
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.space_after = Pt(0)
    after.paragraph_format.line_spacing = 1.0
    r_after = after.add_run(' ')
    set_run_font(r_after, size_pt=3)


def add_figure(doc, img_filename, caption_segments, width_in=4.95):
    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(3)
    p_img.paragraph_format.space_after = Pt(1.5)
    p_img.paragraph_format.keep_with_next = True
    r_img = p_img.add_run()
    r_img.add_picture(str(FIG_DIR / img_filename), width=Inches(width_in))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_cap.paragraph_format.space_before = Pt(0)
    p_cap.paragraph_format.space_after = Pt(3)
    p_cap.paragraph_format.line_spacing = 1.04
    add_rich_runs(p_cap, caption_segments, size_pt=9)


def add_page_number_footer(section):
    footer = section.footer
    p = footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    r1 = p.add_run()
    set_run_font(r1, size_pt=10)
    fldChar1 = parse_xml(r'<w:fldChar %s w:fldCharType="begin"/>' % nsdecls('w'))
    instrText = parse_xml(r'<w:instrText %s xml:space="preserve"> PAGE </w:instrText>' % nsdecls('w'))
    fldChar2 = parse_xml(r'<w:fldChar %s w:fldCharType="separate"/>' % nsdecls('w'))
    fldChar3 = parse_xml(r'<w:fldChar %s w:fldCharType="end"/>' % nsdecls('w'))
    r1._r.append(fldChar1)
    r1._r.append(instrText)
    r1._r.append(fldChar2)
    r1._r.append(fldChar3)


def build_document():
    doc = docx.Document()

    # Base Normal style
    normal = doc.styles['Normal']
    normal.font.name = 'Times New Roman'
    normal.font.size = Pt(11)
    normal.font.color.rgb = BLACK

    # Page setup: A4, single-column, standard 0.80–0.85 in margins for clean 10-page fit
    sec = doc.sections[0]
    sec.page_width = Mm(210)
    sec.page_height = Mm(297)
    sec.top_margin = Inches(0.80)
    sec.bottom_margin = Inches(0.80)
    sec.left_margin = Inches(0.85)
    sec.right_margin = Inches(0.85)
    add_page_number_footer(sec)

    # ---- Title ----
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_before = Pt(0)
    p_title.paragraph_format.space_after = Pt(6)
    p_title.paragraph_format.line_spacing = 1.15
    r_title = p_title.add_run(
        'Real-Time Hybrid Ocean Simulation Combining Gerstner Waves and '
        'Interchangeable CPU/GPU 2D Height-Field Ripples in WebGL'
    )
    set_run_font(r_title, size_pt=16.5, bold=True)

    # ---- Author Placeholders ----
    p_auth = doc.add_paragraph()
    p_auth.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_auth.paragraph_format.space_before = Pt(2)
    p_auth.paragraph_format.space_after = Pt(2)
    add_rich_runs(p_auth, ['[Author Name]'], size_pt=11.5, base_bold=False)

    p_aff = doc.add_paragraph()
    p_aff.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_aff.paragraph_format.space_before = Pt(0)
    p_aff.paragraph_format.space_after = Pt(8)
    p_aff.paragraph_format.line_spacing = 1.12
    add_rich_runs(p_aff, [
        ('i', '[Department of Computer Science], [Institution / University Name], [City, Country]\n'),
        'Email: [author.email@institution.edu]',
    ], size_pt=10.5)

    # ---- Abstract ----
    add_body(doc, [
        ('bi', 'Abstract—'),
        'Browser-based interactive marine environments must synthesize broad ocean swells alongside '
        'localized surface disturbances within strict real-time frame budgets. This paper presents the '
        'design, mathematical formulation, and empirical performance evaluation of an interactive WebGL 2.0 '
        'and Three.js ocean simulation coupling a four-component Gerstner (trochoidal) vertex wave model '
        'with an interchangeable 2D height-field ripple solver operating over a centered 200 m × 200 m '
        'interactive domain. Optical surface shading integrates Schlick Fresnel reflectance, layer-isolated '
        'HDR Preetham sky cubemap reflections, GGX microfacet solar glints, height-modulated absorption '
        'and empirical crest scattering, Jacobian-driven crest foam, and cubemap horizon fog. Interactive '
        'coupling further incorporates pointer raycasting, four-point wave-sampled rigid vessel buoyancy '
        'with steering and wakes, particle rainfall impacts, and unified storm controls. To quantify '
        'computational trade-offs directly on consumer integrated graphics hardware, identical explicit '
        'leapfrog finite-difference recurrences are implemented in JavaScript (CPURippleSolver with 8-bit '
        'DataTexture staging) and WebGL 2.0 ping-pong floating-point render targets (GPURippleSolver in '
        'RGBA32F with 16-impulse uniform batching). Across controlled three-trial experiments on an Intel '
        'Core i5-1135G7 / Intel Iris Xe workstation running Google Chrome 158, the GPU solver matches the '
        'CPU reference within single-precision floating-point tolerance (max absolute error ≤ 4.10 × 10',
        ('sup', '−7'),
        ', RMSE ≤ 4.65 × 10',
        ('sup', '−8'),
        ') while reducing 1024 × 1024 update cost from 16.679 ms (54.16 FPS) to 3.524 ms GPU time and '
        '0.288 ms host dispatch (60.05 FPS, 4.73× solver speedup and 57.9× host offload).',
    ], size_pt=10, space_after=3.5)

    # ---- Keywords ----
    add_body(doc, [
        ('bi', 'Keywords—'),
        'Gerstner waves, height-field ripple simulation, WebGL 2.0, ping-pong render targets, '
        'ocean rendering, GPU performance evaluation.',
    ], size_pt=10, space_after=5)

    # =========================================================================
    # I. INTRODUCTION
    # =========================================================================
    add_section_heading(doc, 'I. INTRODUCTION')

    add_body(doc, [
        'Real-time simulation of open water surfaces plays a central role in maritime training simulators, '
        'interactive virtual worlds, coastal visualization tools, and computer graphics research [1]. Unlike '
        'offline film production, browser-based interactive graphics must execute wave kinematics, dynamic '
        'fluid-structure disturbances, and optical shading continuously inside a 16.67 ms (60 Hz) frame budget '
        'within a constrained JavaScript and WebGL 2.0 runtime. Solving full three-dimensional Navier–Stokes '
        'equations across large ocean extents remains computationally infeasible at interactive rates on '
        'consumer integrated GPUs.',
    ])

    add_body(doc, [
        'Consequently, real-time ocean systems frequently decouple water motion across two distinct spatial '
        'scales [1], [4]. At the macro scale, periodic parametric swells represented by Gerstner (trochoidal) '
        'waves displace mesh vertices analytically in both vertical and horizontal directions, producing '
        'physically plausible sharp crests and broad troughs without solving global linear systems [2]. At the '
        'meso scale, localized interactive ripples from user input, rainfall, and vessel wakes require localized '
        'Eulerian state persistence that analytical periodic functions alone cannot represent. Finite-difference '
        '2D height-field solvers provide a responsive wave-propagation medium capable of superposing arbitrary '
        'point impulses [3].',
    ])

    add_body(doc, [
        'Implementing height-field wave solvers in a browser introduces an important architectural trade-off '
        'between central processing unit (CPU) typed-array solvers and graphics processing unit (GPU) '
        'render-to-texture solvers. CPU iteration is easy to debug and universally portable across WebGL '
        'contexts, yet exhibits quadratic O(N',
        ('sup', '2'),
        ') host-thread loop growth plus texture re-upload overhead as grid resolution N increases. GPU '
        'ping-pong framebuffer passes parallelize cell updates across fragment processors, but introduce FBO '
        'state switching, floating-point linear texture filtering constraints, and multi-source shader '
        'dispatch trade-offs. Many educational and web prototypes adopt one approach ad hoc without verifying '
        'numerical equivalence or measuring crossover scales on shared hardware.',
    ])

    add_body(doc, [
        'This paper addresses that gap through an integrated Three.js and custom GLSL ocean simulation engine '
        'designed for reproducible experimental comparison. Its main technical contributions are: ',
        '(1) a hybrid wave pipeline combining four-component loop-guarded Gerstner swells and analytical '
        'normals with a coupled 200 m × 200 m 2D ripple height-field; ',
        '(2) interchangeable CPU and WebGL 2.0 GPU ping-pong solvers executing the identical discrete wave '
        'recurrence and unified shader decoding contract without runtime GPU-to-CPU readbacks; ',
        '(3) dynamic interaction modules encompassing four-point Gerstner vessel buoyancy with wakes, '
        'rate-throttled particle rain impacts, and unified storm scaling; and ',
        '(4) controlled multi-trial benchmarks measuring live frame rates, non-blocking WebGL 2.0 hardware '
        'timer-query durations, memory footprints, and damping stability limits on integrated GPU hardware.',
    ])

    # =========================================================================
    # II. RELATED WORK
    # =========================================================================
    add_section_heading(doc, 'II. RELATED WORK')

    add_subsection_heading(doc, 'A. Large-Scale Ocean Wave Modeling and Browser Pipelines')
    add_body(doc, [
        'Comprehensive surveys by Iglesias [5] and Darles et al. [1] classify computer graphics water methods '
        'into parametric wave synthesis, spectral Fast Fourier Transform (FFT) oceans, and physically discrete '
        'shallow-water or Navier–Stokes solvers. Parametric trochoidal waves were introduced to computer '
        'graphics by Fournier and Reeves [2], extending Gerstner’s circular particle-orbit theory to synthesize '
        'sharp-crested swells, coastal refraction, and shore-breaking approximations. Hinsinger et al. [6] '
        'adapted Gerstner wave summation for camera-adaptive ocean meshes by filtering spatial frequencies '
        'below vertex spacing to reduce temporal aliasing.',
    ])

    add_body(doc, [
        'With the evolution of programmable shaders, Wang et al. [7] migrated real-time ocean vertex synthesis '
        'and height perturbation directly onto GPU hardware, demonstrating sustained interactive frame rates '
        'relative to host-bound computation. In modern browser graphics, Fan et al. [8] demonstrated large-scale '
        'WebGL oceanic dynamic field visualization utilizing GPU shader stages over subdivided grids. While '
        'FFT spectral approaches synthesize rich isotropic open-ocean variance, parametric four-wave Gerstner '
        'summation provides direct per-wave interpretability, zero inverse-FFT pass overhead, and straightforward '
        'closed-form CPU evaluation for rigid-body buoyancy sampling [2], [6].',
    ])

    add_subsection_heading(doc, 'B. Height-Field Ripples, Wakes, and Environmental Coupling')
    add_body(doc, [
        'Grid-based 2D height-field wave simulation was established in computer graphics by Kass and Miller [3], '
        'who discretized linearized shallow-water equations on a regular lattice. Explicit central-difference '
        'schemes must obey the Courant–Friedrichs–Lewy (CFL) stability condition [9], bounding wave speed '
        'relative to grid spacing and time step. O’Brien and Hodgins [10] coupled height-field grids with '
        'vertical columns and particle spray to synthesize splashes and ripples from impacting objects.',
    ])

    add_body(doc, [
        'To support vast domains with moving obstacles without full 3D grids, Chentanez and Müller [4] combined '
        'tall-cell grids and height fields with procedural surface waves for real-time small-scale details. '
        'Thürey et al. [12] coupled two-dimensional shallow-water height grids with dynamic rigid bodies and '
        'overturning particle sheets for breaking crests. Alternative Lagrangian and semi-analytical wave '
        'formulations avoid grid Courant limits entirely: Yuksel et al. [11] propagated surface impulses as '
        'moving wave particles ideal for boat wakes, Canabal et al. [13] convolved surface heights with '
        'spatially compact dispersion kernels, and Schreck et al. [14] applied closed-form fundamental '
        'solutions and wavelets for obstacle-coupled circular ripples. The present work focuses intentionally '
        'on comparing Eulerian finite-difference solvers on CPU versus WebGL 2.0 ping-pong textures because '
        'uniform grids map cleanly onto fragment shaders and expose exact O(N',
        ('sup', '2'),
        ') scaling behavior across standard texture resolutions.',
    ])

    add_subsection_heading(doc, 'C. Ocean Optical Rendering, Foam, and Atmospheric Lighting')
    add_body(doc, [
        'Realistic water appearance depends heavily on dielectric air–water reflectance and surface normal '
        'roughness [15]. Schlick’s polynomial approximation [16] provides an efficient evaluation of Fresnel '
        'reflectance that preserves grazing-angle sky mirroring and steep-angle subsurface visibility. Walter et '
        'al. [17] formalized the GGX (Trowbridge–Reitz) microfacet normal distribution and Smith shadowing '
        'function, widely adopted for crisp solar specular glints on perturbed water slopes. To suppress distant '
        'specular shimmer when waves shrink below pixel size, Bruneton et al. [18] unified geometric '
        'displacement, per-pixel normals, and filtered BRDF slope variance across viewing distances. Surface '
        'whitecaps and crest foam are frequently driven by horizontal Jacobian crest compression following '
        'Dupuy and Bruneton [19], while dynamic sky radiance uses Preetham et al.’s [20] analytical daylight '
        'model parameterized by solar position and atmospheric turbidity.',
    ])

    # =========================================================================
    # III. SYSTEM ARCHITECTURE AND METHODOLOGY
    # =========================================================================
    add_section_heading(doc, 'III. SYSTEM ARCHITECTURE AND METHODOLOGY')

    add_subsection_heading(doc, 'A. Modular Simulation Pipeline')
    add_body(doc, [
        'The application is constructed using ES Modules, Three.js (v0.187.0), Vite (v8.3.8), lil-gui '
        '(v0.21.0), and Stats.js (v0.17.0) atop WebGL 2.0. Rendering orchestration resides in core managers '
        '(Renderer, SceneManager, CameraManager with damped OrbitControls, and a delta-time-clamped '
        'AnimationLoop bounded at Δt ≤ 0.1 s). Ocean geometry covers a 400 m × 400 m horizontal plane '
        'subdivided into 256 × 256 grid segments by default (configurable across 64, 128, 256, 384, and 512). '
        'Simulation state is cleanly decoupled from rendering passes via an abstract RippleSolver interface '
        'governing CPURippleSolver and GPURippleSolver.',
    ])

    add_subsection_heading(doc, 'B. Gerstner Wave Formulation and Analytical Normals')
    add_body(doc, [
        'For N = 4 superposed directional waves evaluated at horizontal rest position ',
        ('bi', 'p'), ('sub', '0'), ' = (', ('i', 'x'), ('sub', '0'), ', ', ('i', 'z'), ('sub', '0'),
        ') and simulation time ', ('i', 't'), ', each component ', ('i', 'i'), ' defines angular spatial '
        'frequency (wavenumber) ', ('i', 'k'), ('isub', 'i'), ', deep-water gravity dispersion angular '
        'frequency ', ('i', 'ω'), ('isub', 'i'), ', and phase ', ('i', 'θ'), ('isub', 'i'), ' identically in '
        'both GerstnerWaves.js and the custom GLSL vertex shader water.vert.glsl:',
    ])

    add_equation(doc, [
        ('i', 'k'), ('isub', 'i'), ' = 2π / ', ('i', 'λ'), ('isub', 'i'), ',    ',
        ('i', 'ω'), ('isub', 'i'), ' = ', ('i', 's'), ('isub', 'i'), ' √(', ('i', 'g'), ('i', 'k'), ('isub', 'i'), '),    ',
        ('i', 'θ'), ('isub', 'i'), ' = ', ('i', 'k'), ('isub', 'i'), ' (',
        ('bi', 'D'), ('isub', 'i'), ' · ', ('bi', 'p'), ('sub', '0'), ') − ',
        ('i', 'ω'), ('isub', 'i'), ('i', 't'),
    ], 1)

    add_body(doc, [
        'where ', ('i', 'λ'), ('isub', 'i'), ' is wavelength (m), ', ('i', 'g'), ' = 9.81 m/s', ('sup', '2'),
        ', ', ('i', 's'), ('isub', 'i'), ' is a dimensionless speed multiplier, and ',
        ('bi', 'D'), ('isub', 'i'), ' = (cos ', ('i', 'α'), ('isub', 'i'), ', sin ', ('i', 'α'), ('isub', 'i'),
        ') is the unit propagation direction vector. Excessive steepness can cause Gerstner orbits to fold '
        'through themselves, creating inverted geometry loops [2]. The CPU parameter packer prevents '
        'self-intersection across ', ('i', 'N'), ('sub', 'act'), ' active waves using loop-guard clamping '
        'between user-scaled steepness ', ('i', 'S̃'), ('isub', 'i'), ' ∈ [0, 1] and scaled amplitude ',
        ('i', 'A'), ('isub', 'i'), ':',
    ])

    add_equation(doc, [
        ('i', 'Q'), ('isub', 'i'), ' = ', ('i', 'S̃'), ('isub', 'i'),
        ' / max(1.0, ', ('i', 'N'), ('sub', 'act'), ' · ', ('i', 'S̃'), ('isub', 'i'), ' · ',
        ('i', 'k'), ('isub', 'i'), ' · ', ('i', 'A'), ('isub', 'i'), ')',
    ], 2)

    add_body(doc, [
        'Setting global steepness scale to zero yields ', ('i', 'Q'), ('isub', 'i'), ' = 0, cleanly reducing '
        'motion to pure vertical sine waves without changing shader loop structure. Superposed vertex '
        'displacement ', ('bi', 'P'), ' = (', ('i', 'x'), ', ', ('i', 'y'), ', ', ('i', 'z'), ') is:',
    ])

    add_equation(doc, [
        ('i', 'x'), ' = ', ('i', 'x'), ('sub', '0'), ' + ∑', ('isub', 'i'), ' ',
        ('i', 'Q'), ('isub', 'i'), ('i', 'A'), ('isub', 'i'), ('i', 'D'), ('isub', 'ix'), ' cos(', ('i', 'θ'), ('isub', 'i'), '),    ',
        ('i', 'y'), ' = ∑', ('isub', 'i'), ' ', ('i', 'A'), ('isub', 'i'), ' sin(', ('i', 'θ'), ('isub', 'i'), '),    ',
        ('i', 'z'), ' = ', ('i', 'z'), ('sub', '0'), ' + ∑', ('isub', 'i'), ' ',
        ('i', 'Q'), ('isub', 'i'), ('i', 'A'), ('isub', 'i'), ('i', 'D'), ('isub', 'iz'), ' cos(', ('i', 'θ'), ('isub', 'i'), ')',
    ], 3)

    add_body(doc, [
        'Exact surface tangents ', ('bi', 'T'), ('isub', 'x'), ' = ∂', ('bi', 'P'), '/∂', ('i', 'x'), ('sub', '0'),
        ' and ', ('bi', 'T'), ('isub', 'z'), ' = ∂', ('bi', 'P'), '/∂', ('i', 'z'), ('sub', '0'),
        ' are accumulated directly within the vertex loop alongside position:',
    ])

    add_equation(doc, [
        ('bi', 'T'), ('isub', 'x'), ' = [ 1 − ∑ ', ('i', 'D'), ('isub', 'ix'), ('sup', '2'), ' ', ('i', 'ψ'), ('isub', 'i'),
        ',   ∑ ', ('i', 'D'), ('isub', 'ix'), ' ', ('i', 'φ'), ('isub', 'i'),
        ',   −∑ ', ('i', 'D'), ('isub', 'ix'), ('i', 'D'), ('isub', 'iz'), ' ', ('i', 'ψ'), ('isub', 'i'), ' ]',
        ('sup', 'T'),
    ], 4)

    add_equation(doc, [
        ('bi', 'T'), ('isub', 'z'), ' = [ −∑ ', ('i', 'D'), ('isub', 'ix'), ('i', 'D'), ('isub', 'iz'), ' ', ('i', 'ψ'), ('isub', 'i'),
        ',   ∑ ', ('i', 'D'), ('isub', 'iz'), ' ', ('i', 'φ'), ('isub', 'i'),
        ',   1 − ∑ ', ('i', 'D'), ('isub', 'iz'), ('sup', '2'), ' ', ('i', 'ψ'), ('isub', 'i'), ' ]',
        ('sup', 'T'),
    ], 5)

    add_body(doc, [
        'where ', ('i', 'ψ'), ('isub', 'i'), ' = ', ('i', 'Q'), ('isub', 'i'), ('i', 'k'), ('isub', 'i'),
        ('i', 'A'), ('isub', 'i'), ' sin(', ('i', 'θ'), ('isub', 'i'), ') and ',
        ('i', 'φ'), ('isub', 'i'), ' = ', ('i', 'k'), ('isub', 'i'), ('i', 'A'), ('isub', 'i'),
        ' cos(', ('i', 'θ'), ('isub', 'i'), '). Cross product ',
        ('bi', 'N'), ('isub', 'G'), ' = normalize(', ('bi', 'T'), ('isub', 'z'), ' × ', ('bi', 'T'), ('isub', 'x'), ') '
        'defines the upward unit Gerstner normal in Three.js right-handed coordinates, while the horizontal '
        'Jacobian determinant ', ('i', 'J'), ' = ', ('i', 'T'), ('isub', 'xx'), ('i', 'T'), ('isub', 'zz'),
        ' − ', ('i', 'T'), ('isub', 'xz'), ('i', 'T'), ('isub', 'zx'),
        ' identifies horizontal crest compression (', ('i', 'J'), ' < 1) for foam synthesis [19].',
    ])

    add_subsection_heading(doc, 'C. 2D Height-Field Ripple Formulation and CFL Stability')
    add_body(doc, [
        'Small-scale ripples evolve on an N × N Cartesian grid covering world coordinates ',
        ('i', 'x'), ', ', ('i', 'z'), ' ∈ [−100 m, +100 m], mapped linearly to normalized UV coordinates '
        '(', ('i', 'u'), ', ', ('i', 'v'), ') = ((', ('i', 'x'), ' + 100)/200, (', ('i', 'z'), ' + 100)/200). '
        'Time integration uses a semi-fixed accumulator executing at 60 steps/s whenever frame Δ', ('i', 't'),
        ' is clamped below 0.1 s. Both CPU and GPU solvers advance interior nodes ',
        ('i', 'i'), ', ', ('i', 'j'), ' ∈ [1, N − 2] using the explicit second-order leapfrog wave recurrence:',
    ])

    add_equation(doc, [
        ('i', 'h'), ('sup', 'n+1'), ('isub', 'i,j'), ' = [ (',
        ('i', 'h'), ('sup', 'n'), ('isub', 'i−1,j'), ' + ',
        ('i', 'h'), ('sup', 'n'), ('isub', 'i+1,j'), ' + ',
        ('i', 'h'), ('sup', 'n'), ('isub', 'i,j−1'), ' + ',
        ('i', 'h'), ('sup', 'n'), ('isub', 'i,j+1'), ') / 2 − ',
        ('i', 'h'), ('sup', 'n−1'), ('isub', 'i,j'), ' ] · ', ('i', 'd'),
    ], 6)

    add_body(doc, [
        'where ', ('i', 'd'), ' is a scalar per-step damping multiplier (default ', ('i', 'd'), ' = 0.990). '
        'Comparing (6) with the canonical explicit central-difference discretization of the 2D scalar wave '
        'equation ∂', ('sup', '2'), ('i', 'h'), '/∂', ('i', 't'), ('sup', '2'), ' = ', ('i', 'c'), ('sup', '2'),
        '∇', ('sup', '2'), ('i', 'h'), ', namely ',
        ('i', 'h'), ('sup', 'n+1'), ('isub', 'i,j'), ' = 2', ('i', 'h'), ('sup', 'n'), ('isub', 'i,j'),
        ' − ', ('i', 'h'), ('sup', 'n−1'), ('isub', 'i,j'), ' + ', ('i', 'r'), ('sup', '2'),
        '(∑', ('sub', 'nbrs'), ' ', ('i', 'h'), ('sup', 'n'), ' − 4', ('i', 'h'), ('sup', 'n'), ('isub', 'i,j'),
        ') with Courant number ', ('i', 'r'), ' = ', ('i', 'c'), 'Δ', ('i', 't'), '/Δ', ('i', 'x'), ', '
        'choosing ', ('i', 'r'), ('sup', '2'), ' = 1/2 cancels the center 2', ('i', 'h'), ('sup', 'n'), ('isub', 'i,j'),
        ' term and yields the exact 1/2 neighbor multiplier. Thus, the scheme operates directly at the '
        '2D Von Neumann CFL stability boundary ', ('i', 'c'), 'Δ', ('i', 't'), '/Δ', ('i', 'x'), ' = 1/√2 [9], '
        'requiring 0 < ', ('i', 'd'), ' ≤ 1.0 to maintain bounded wave energy. All four perimeter boundaries ('
        'i = 0, i = N − 1, j = 0, j = N − 1) clamp to zero (Dirichlet reflective borders). Point impulses add a '
        'Gaussian profile Δ', ('i', 'h'), ' = ', ('i', 's'), ' exp(−‖', ('bi', 'x'), ' − ', ('bi', 'x'), ('sub', '0'),
        '‖', ('sup', '2'), ' / (2', ('i', 'r'), ('sub', 'px'), ('sup', '2'), ')) within distance 2',
        ('i', 'r'), ('sub', 'px'), ' equally to both ', ('i', 'h'), ('sup', 'n'), ' and ',
        ('i', 'h'), ('sup', 'n−1'), ' (zero initial velocity). Because (6) is a simplified linearized PDE, it '
        'cannot capture non-linear dispersion curves, overturning breaking waves, vorticity, or viscous drag [1], [13].',
    ])

    add_subsection_heading(doc, 'D. Ripple Height-Gradient Normals and Optical Shading')
    add_body(doc, [
        'In water.vert.glsl, vertices inside the 200 m × 200 m active mask decode red-channel ripple height via '
        'a solver-invariant transform ', ('i', 'h'), ('sub', 'r'), ' = clamp((', ('i', 'tex'), '.r − ',
        ('i', 'u'), ('sub', 'off'), ') · ', ('i', 'u'), ('sub', 'scale'), ', −1, 1) · ',
        ('i', 'S'), ('sub', 'r'), ', adding ', ('i', 'h'), ('sub', 'r'), ' to vertical displacement. Surface slopes '
        'are estimated via symmetric 4-tap finite differences across ', ('i', 'ε'), ' = 1.5 / 200.0 UV units and '
        'blended with the Gerstner normal:',
    ])

    add_equation(doc, [
        ('bi', 'N'), ('sub', 'blend'), ' = normalize([ ',
        ('i', 'N'), ('isub', 'Gx'), ' − ∂', ('i', 'h'), ('sub', 'r'), '/∂', ('i', 'x'), ',   ',
        ('i', 'N'), ('isub', 'Gy'), ',   ',
        ('i', 'N'), ('isub', 'Gz'), ' − ∂', ('i', 'h'), ('sub', 'r'), '/∂', ('i', 'z'), ' ])',
    ], 7)

    add_body(doc, [
        'In water.frag.glsl, sub-grid capillary slopes from two scrolled octaves of 2D value noise are faded '
        'smoothly across distance 25–145 m to mitigate horizon aliasing [18]. Optical shading blends refracted '
        'depth-modulated body color (plus an empirical forward-scattering crest term) with sky reflection ',
        ('bi', 'R'), ' = reflect(−', ('bi', 'V'), ', ', ('bi', 'N'), ') (', ('i', 'R'), ('isub', 'y'), ' ≥ 0.015) '
        'via Schlick Fresnel [16] with ', ('i', 'F'), ('sub', '0'), ' = 0.02 and power ', ('i', 'p'), ' = 5.0:',
    ])

    add_equation(doc, [
        ('i', 'F'), '(', ('bi', 'N'), ', ', ('bi', 'V'), ') = ', ('i', 'F'), ('sub', '0'),
        ' + (1 − ', ('i', 'F'), ('sub', '0'), ')(1 − max(', ('bi', 'N'), ' · ', ('bi', 'V'), ', 0))', ('sup', '5'),
    ], 8)

    add_body(doc, [
        'Sky radiance comes from a static 256 × 256 HalfFloatType cubemap captured on layer 1 from Three.js '
        'Preetham Sky [20] with sun-disc disabled and NoToneMapping to avoid cubemap aliasing and double tone '
        'mapping. Solar highlights evaluate the GGX microfacet specular term [17], while crest foam mixes '
        'compression (1 − ', ('i', 'J'), ') and wave elevation modulated by two-octave noise, faded beyond 110–240 m '
        '[19]. Exponential squared horizon fog samples the sky cubemap slightly above the view horizon prior '
        'to single-pass ACES filmic tone mapping.',
    ])

    # =========================================================================
    # IV. IMPLEMENTATION
    # =========================================================================
    add_section_heading(doc, 'IV. IMPLEMENTATION')

    add_subsection_heading(doc, 'A. CPU vs. GPU Ping-Pong Ripple Solvers')
    add_body(doc, [
        'Both solvers inherit RippleSolver and execute identical time stepping without modifying Water.js '
        'control flow:',
    ])
    add_bullet(doc, [
        ('b', 'CPURippleSolver and RippleTexture: '),
        'Allocates two persistent Float32Array buffers (_curr, _prev) swapped via reference assignment each '
        'substep. Heights in [−1, 1] encode linearly into an RGBA8 Uint8Array DataTexture initialized to neutral '
        'R = 128, A = 255 (getDecodeParams() = {0.5, 2.0}) so hardware LinearFilter sampling works universally '
        'without requiring floating-point texture linear extensions. Host + GPU footprint totals 16·N',
        ('sup', '2'), ' bytes (12·N', ('sup', '2'), ' host, 4·N', ('sup', '2'), ' VRAM).',
    ])
    add_bullet(doc, [
        ('b', 'GPURippleSolver: '),
        'Maintains two WebGLRenderTarget buffers (depth/stencil/mipmaps disabled), encoding both time slices in '
        'one texel (.r = h', ('sup', 'n'), ', .g = h', ('sup', 'n−1'), '). Reading source target A allows '
        'rippleUpdate.frag.glsl to evaluate Equation (6) and write (h', ('sup', 'n+1'), ', h', ('sup', 'n'), ') '
        'to target B in one orthographic fullscreen quad pass, reporting getDecodeParams() = {0.0, 1.0}. At '
        'initialization, _selectTextureType() probes EXT_color_buffer_float and OES_texture_float_linear, '
        'selecting 32-bit FloatType (RGBA32F, 32·N', ('sup', '2'), ' bytes VRAM) when filterable or HalfFloatType '
        '(RGBA16F, 16·N', ('sup', '2'), ' bytes) otherwise. Multiple per-frame impulses queue into a pre-allocated '
        '16-slot uniform vector array flushed once per batch via rippleImpulse.frag.glsl, eliminating per-raindrop '
        'render passes and zeroing runtime GPU-to-CPU readbacks. Toggling Solver Type disposes the active solver '
        'and clears height state rather than reading back GPU memory.',
    ])

    add_subsection_heading(doc, 'B. Interactive Boat, Wakes, Rain, and Storm Coordination')
    add_body(doc, [
        ('b', 'Procedural Vessel and 4-Point Buoyancy (Boat.js): '),
        'A multi-primitive THREE.Group vessel (~7.2 m hull, extruded deck/trim, cabin, bridge glass, mast, '
        'and twin outboards) maintains local −Z forward in intrinsic YXZ Euler space. Because Gerstner waves shift '
        'vertices horizontally, simply reading evaluateAt(w', ('sub', 'x'), ', w', ('sub', 'z'), ') introduces '
        'horizontal phase offset. Instead, _sampleWaterHeightAt() performs two zero-allocation fixed-point '
        'iterations (r ← r + w − P', ('sub', 'xz'), '(r)) around bow (−3.1 m), stern (+3.1 m), port (−1.15 m), '
        'and starboard (+1.15 m) probes. Target heave averages the four elevations plus draft offset (−0.08 m), '
        'while target pitch and roll derive from atan2(y', ('sub', 'bow'), ' − y', ('sub', 'stern'), ', L) and '
        'atan2(y', ('sub', 'stbd'), ' − y', ('sub', 'port'), ', W) minus a slight turn-bank term, smoothed '
        'exponentially via (1 − e', ('sup', '−kΔt'), '). Autopilot sails a bounded figure-8 inside [−100, +100] m '
        'and automatically yields to WASD/Arrow manual steering. Moving above 0.35 m/s triggers 12 Hz stern wake '
        'impulses via water.addRippleAt().',
    ])
    add_body(doc, [
        ('b', 'Rain Particles (Rain.js) and Storm Mood (Weather.js): '),
        'Rain pre-allocates 2,800 vertical-streak THREE.Points over [−100, +100]', ('sup', '2'),
        ' adjusted dynamically via BufferGeometry.setDrawRange() with zero allocation churn. Particles crossing '
        'y ≤ 0 respawn aloft and inject velocity-scaled ripples (strength proportional to fallVel / 25.0) capped '
        'by both a rate accumulator (300 · intensity Hz) and maxImpulsesPerFrame = 12 so all rain impacts fit in '
        'a single 16-slot GPU impulse batch. Weather.js interpolates Storm Intensity ∈ [0, 1] across five piecewise-linear '
        'anchors (default 0.25 breeze), coordinating wave amplitude/steepness/speed, foam thresholds, micro-detail, '
        'roughness, rain density/wind, boat cruise/wakes, Preetham turbidity/2D analytical cloud coverage, '
        'light intensities, exposure, and sky cubemap updates only when the storm slider changes, leaving manual '
        'wave and material sliders independently editable.',
    ])

    # =========================================================================
    # V. EXPERIMENTAL SETUP AND RESULTS
    # =========================================================================
    add_section_heading(doc, 'V. EXPERIMENTAL SETUP AND RESULTS')

    add_subsection_heading(doc, 'A. Hardware, Software, and Controlled Protocol')
    add_body(doc, [
        'All benchmarks executed on the identical machine and browser environment summarized in Table I. During '
        'isolated performance trials (Experiments A–E), PerformanceLogger.js positioned the camera identically at '
        '(28, 16, 42) targeting (0, 0, 0) with Boat and Rain disabled so workloads remained invariant. Each '
        'configuration executed 18–20 warmup frames followed by 60 measured frames (25 frames for CPU 1024 × 1024) '
        'across 3 independent trials. Non-blocking WebGL 2.0 EXT_disjoint_timer_query_webgl2 rings captured hardware '
        'GPU pass durations directly on Intel Iris Xe while discarding any disjoint frames; Chrome’s SwapChain '
        'enforced 60 Hz compositor VSync on displayed frames.',
    ])

    add_academic_table(
        doc,
        [('b', 'TABLE I. '), 'Verified Experimental Hardware and Software Configuration'],
        ['Component', 'Measured Specification'],
        [
            ['CPU', '11th Gen Intel Core i5-1135G7 @ 2.40 GHz (4 cores, 8 logical threads)'],
            ['GPU / Architecture', 'Intel Iris Xe Graphics (0x00009A49, unified system memory)'],
            ['Driver & Graphics API', 'Driver 32.0.101.5989, ANGLE Direct3D11 (vs_5_0 / ps_5_0), WebGL 2.0'],
            ['System RAM / OS', '8 GB RAM (8,047,936 KB visible), Windows 11 Home (Build 22631, 64-bit)'],
            ['Browser & Stack', 'Google Chrome 158.0.8127.38 (1280×720, dpr = 1.0), Three.js 0.187.0, Vite 8.3.8'],
        ],
        [1.9, 4.3],
        [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT]
    )

    add_subsection_heading(doc, 'B. CPU vs. GPU Numerical Equivalence')
    add_body(doc, [
        'Using diagnostic readback utility compareSolvers(), two simultaneous Gaussian impulses ((0.5, 0.5, '
        'r = 6, s = 0.80) and (0.32, 0.68, r = 4, s = 0.45), d = 0.990) were stepped identically on CPU '
        'Float32Array and Chrome WebGL 2.0 FloatType (RGBA32F). Across 128 × 128 (30 steps), 256 × 256 (60 steps), '
        'and 512 × 512 (30 steps), maximum cell-wise error stayed ≤ 4.10 × 10', ('sup', '−7'),
        ', RMSE stayed between 1.29 × 10', ('sup', '−8'), ' and 4.65 × 10', ('sup', '−8'),
        ', relative total energy difference remained ≤ 1.06 × 10', ('sup', '−6'),
        ', and all boundary borders measured strictly 0.0 on both solvers.',
    ])

    add_subsection_heading(doc, 'C. Experiment A: Sine vs. Gerstner Wave Models')
    add_body(doc, [
        'Visual comparison at identical frozen time t = 4.0 s (1.65× wave amplitude, Fig. 1) confirms that '
        'horizontal Gerstner advection pinches wave crests sharply and flattens troughs relative to symmetric '
        'sinusoidal profiles. Wireframe inspection (Fig. 2a) confirms vertex compression feeding Jacobian foam '
        'detection, paired with continuous blended analytic surface normals (Fig. 2b). No formal human preference '
        'survey was conducted in this study; instead, objective GPU render timings are reported in Table II '
        'and Fig. 4b. At 256 × 256 segments, both models remain locked at ~60.1 FPS because water.vert.glsl '
        'executes the same 4-wave trigonometric tangent loop whether Q = 0 or Q > 0; at 512 × 512 segments '
        '(524,288 triangles), vertex shading cost diverges slightly (52.45 vs. 47.05 FPS).',
    ])

    add_figure(doc, 'journal_fig1_sine_vs_gerstner.png', [
        ('b', 'Fig. 1. '),
        'Visual comparison at frozen simulation time ', ('i', 't'), ' = 4.0 s and 1.65× wave amplitude: ',
        '(a) sinusoidal waves (', ('i', 'Q'), ' = 0) exhibit symmetric rounded crests; ',
        '(b) Gerstner waves (', ('i', 'Q'), ' > 0) pinch crests sharper and broaden troughs.',
    ])

    add_figure(doc, 'journal_fig2_mesh_and_normals.png', [
        ('b', 'Fig. 2. '),
        '(a) Subdivided 256 × 256 wireframe illustrating horizontal trochoidal crest compression; ',
        '(b) world-space blended analytic normals combining Gerstner tangents and micro-wave detail.',
    ])

    add_academic_table(
        doc,
        [('b', 'TABLE II. '), 'Experiment A: Sine vs. Gerstner Wave Performance (3 Trials / Condition)'],
        ['Wave Model', 'Mesh Segments', 'Mean FPS (±SD)', 'Frame Time (ms)', 'GPU Render Pass (ms ±SD)'],
        [
            ['Sine (Q = 0)', '256 × 256', '60.09 ± 0.04', '16.642', '5.675 ± 0.731'],
            ['Gerstner (Q > 0)', '256 × 256', '60.07 ± 0.04', '16.649', '4.626 ± 0.670'],
            ['Sine (Q = 0)', '512 × 512', '52.45 ± 7.36', '19.329', '7.395 ± 1.017'],
            ['Gerstner (Q > 0)', '512 × 512', '47.05 ± 0.92', '21.262', '9.076 ± 1.003'],
        ],
        [1.35, 1.15, 1.25, 1.15, 1.30],
        [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT]
    )

    add_subsection_heading(doc, 'D. Experiment B: CPU vs. GPU Ripple Solver Scaling Across Grid Sizes')
    add_body(doc, [
        'Table III and Fig. 3 compare CPU and GPU solvers under four simultaneous continuous impulses per frame '
        'across grids 64 × 64 through 1024 × 1024. On 64 × 64 (4,096 cells), CPU update+pack (0.260 ms) slightly '
        'outperforms GPU (0.456 ms host dispatch + 0.663 ms GPU pass) due to WebGL FBO setup overhead. Above '
        '128 × 128, GPU parallelism dominates: at 1024 × 1024 (1,048,576 cells), CPU iteration consumes '
        '16.679 ms per frame—exhausting the 16.67 ms 60 Hz budget and dropping Chrome to 54.16 FPS—whereas GPU '
        'RGBA32F solves in 3.524 ms with 0.288 ms host dispatch, sustaining 60.05 ± 0.02 FPS (4.73× faster '
        'computation, 57.9× lower JS thread occupancy) at twice the total buffer allocation (32 MB vs. 16 MB).',
    ])

    add_figure(doc, 'journal_chart1_cpu_vs_gpu.png', [
        ('b', 'Fig. 3. '),
        'Experiment B across grid sizes 64 × 64 to 1024 × 1024 (3 trials/condition): ',
        '(a) ripple update latency comparing host JS time, WebGL 2.0 timer-query GPU execution, and dispatch overhead; ',
        '(b) average FPS and allocated ripple buffer memory.',
    ])

    add_academic_table(
        doc,
        [('b', 'TABLE III. '), 'Experiment B: CPU vs. GPU Ripple Solver Across Grid Resolutions (3 Trials / Condition)'],
        ['Solver', 'Grid Size', 'Mean FPS (±SD)', 'Frame (ms)', 'Host Time (ms ±SD)', 'GPU Pass (ms ±SD)', 'Mem (MB)'],
        [
            ['CPU', '64 × 64', '59.87 ± 0.42', '16.702', '0.260 ± 0.052', '—', '0.063'],
            ['GPU', '64 × 64', '60.11 ± 0.01', '16.636', '0.456 ± 0.036', '0.663 ± 0.041', '0.125'],
            ['CPU', '128 × 128', '60.11 ± 0.03', '16.636', '0.638 ± 0.096', '—', '0.250'],
            ['GPU', '128 × 128', '60.05 ± 0.04', '16.653', '0.307 ± 0.027', '0.727 ± 0.030', '0.500'],
            ['CPU', '256 × 256', '60.17 ± 0.05', '16.618', '1.793 ± 0.349', '—', '1.000'],
            ['GPU', '256 × 256', '60.04 ± 0.04', '16.655', '0.255 ± 0.021', '0.868 ± 0.076', '2.000'],
            ['CPU', '512 × 512', '60.34 ± 0.05', '16.573', '4.751 ± 0.129', '—', '4.000'],
            ['GPU', '512 × 512', '60.04 ± 0.01', '16.654', '0.266 ± 0.021', '1.488 ± 0.098', '8.000'],
            ['CPU', '1024 × 1024', '54.16 ± 1.54', '18.473', '16.679 ± 0.604', '—', '16.000'],
            ['GPU', '1024 × 1024', '60.05 ± 0.02', '16.652', '0.288 ± 0.011', '3.524 ± 0.127', '32.000'],
        ],
        [0.62, 0.88, 1.05, 0.72, 1.15, 1.12, 0.66],
        [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT]
    )

    add_subsection_heading(doc, 'E. Experiment C: Ocean Mesh Resolution Scaling')
    add_body(doc, [
        'Table IV and Fig. 4a isolate vertex and triangle count scaling from 64 × 64 (8,192 triangles, 0.18 MB) '
        'up to 512 × 512 (524,288 triangles, 14.03 MB). Increasing geometry complexity 64× adds only 2.639 ms to '
        'the GPU render pass (3.266 ms to 5.905 ms), showing that full-screen fragment shading across 1280 × 720 '
        'pixels (~3 ms baseline) dominates on smaller meshes.',
    ])

    add_figure(doc, 'journal_chart2_mesh_and_waves.png', [
        ('b', 'Fig. 4. '),
        '(a) Experiment C ocean mesh triangle scaling versus GPU render pass time and buffer size; ',
        '(b) Experiment A Sine vs. Gerstner GPU render pass comparison at 256 × 256 and 512 × 512.',
    ])

    add_academic_table(
        doc,
        [('b', 'TABLE IV. '), 'Experiment C: Ocean Mesh Subdivision Resolution (3 Trials / Condition)'],
        ['Segments', 'Vertices', 'Triangles', 'Mean FPS (±SD)', 'GPU Render Pass (ms ±SD)', 'Buffer (MB)'],
        [
            ['64 × 64', '4,225', '8,192', '60.03 ± 0.01', '3.266 ± 0.175', '0.1758'],
            ['128 × 128', '16,641', '32,768', '60.02 ± 0.01', '4.202 ± 0.177', '0.6953'],
            ['256 × 256', '66,049', '131,072', '60.02 ± 0.01', '4.884 ± 0.228', '3.5157'],
            ['384 × 384', '148,225', '294,912', '60.04 ± 0.04', '5.228 ± 0.305', '7.8985'],
            ['512 × 512', '263,169', '524,288', '60.03 ± 0.02', '5.905 ± 0.188', '14.0313'],
        ],
        [0.85, 0.85, 0.90, 1.15, 1.55, 0.90],
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT]
    )

    add_subsection_heading(doc, 'F. Experiment D (Damping) and Experiment E (Simultaneous Sources)')
    add_body(doc, [
        'Table V and Fig. 5a quantify ripple energy decay lifetimes (from initial E', ('sub', '0'),
        ' = 71.0061, peak ', ('i', 'h'), ('sub', '0'), ' = 0.7945 at 256 × 256, 60 Hz) across damping values '
        '0.900–1.005. Damping d = 0.900 dissipates 99% of wave energy in 0.533 s (32 steps), whereas default '
        'd = 0.990 preserves visible rings over 6.367 s (1% energy) to 10.283 s (0.1% energy). Setting '
        'd = 1.005 > 1.0 produces immediate exponential instability (peak diverging past 10.027), confirming the '
        'theoretical stability bound. Table VI and Fig. 5b evaluate scaling from 1 to 100 simultaneous impulses '
        'injected inside the timed step loop at 256 × 256: CPU subsystem time rises +1.31 ms (1.539 to 2.850 ms), '
        'whereas batched GPU execution increases by only +0.279 ms (0.970 to 1.249 ms across 1–7 shader batches).',
    ])

    add_figure(doc, 'journal_chart3_damping_and_sources.png', [
        ('b', 'Fig. 5. '),
        '(a) Experiment D energy decay lifetime to 1% and 0.1% thresholds across damping values; ',
        '(b) Experiment E scaling from 1 to 100 simultaneous sources per frame on a 256 × 256 grid.',
    ])

    add_academic_table(
        doc,
        [('b', 'TABLE V. '), 'Experiment D: Damping Coefficient Lifetime & Stability (256 × 256 Grid, 60 Hz)'],
        ['Damping (d)', 'Steps to 1% E', 'Time to 1% (s)', 'Steps to 0.1% E', 'Time to 0.1% (s)', 'Peak |h| @ 1,200 Steps', 'Status'],
        [
            ['0.900', '32', '0.533', '60', '1.000', '3.16 × 10⁻²⁹', 'Stable (fast decay)'],
            ['0.950', '73', '1.217', '124', '2.067', '3.54 × 10⁻¹⁵', 'Stable'],
            ['0.980', '196', '3.267', '311', '5.183', '4.82 × 10⁻⁷', 'Stable'],
            ['0.990', '382', '6.367', '617', '10.283', '1.94 × 10⁻⁴', 'Stable (default)'],
            ['0.995', '757', '12.617', '> 1,200', '> 20.0', '4.37 × 10⁻³', 'Stable'],
            ['0.999', '> 1,200', '> 20.0', '> 1,200', '> 20.0', '4.16 × 10⁻²', 'Stable (18.4% E left)'],
            ['1.005', '—', '—', '—', '—', '10.027 (diverged)', 'Unstable (blow-up)'],
        ],
        [0.80, 0.80, 0.82, 0.85, 0.85, 1.13, 0.95],
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.LEFT]
    )

    add_academic_table(
        doc,
        [('b', 'TABLE VI. '), 'Experiment E: Simultaneous Ripple Source Scaling (256 × 256 Grid, 3 Trials / Condition)'],
        ['Sources / Frame', 'CPU Total (ms ±SD)', 'GPU Host Dispatch (ms ±SD)', 'GPU Hardware Pass (ms ±SD)', 'GPU Impulse Batches'],
        [
            ['1', '1.539 ± 0.363', '0.299 ± 0.021', '0.970 ± 0.116', '1'],
            ['5', '1.303 ± 0.130', '0.257 ± 0.010', '0.858 ± 0.039', '1'],
            ['10', '1.392 ± 0.086', '0.262 ± 0.016', '0.891 ± 0.075', '1'],
            ['25', '1.606 ± 0.023', '0.268 ± 0.009', '1.030 ± 0.091', '2'],
            ['50', '1.841 ± 0.158', '0.276 ± 0.016', '1.089 ± 0.007', '4'],
            ['100', '2.850 ± 0.741', '0.349 ± 0.021', '1.249 ± 0.120', '7'],
        ],
        [1.05, 1.35, 1.40, 1.40, 1.00],
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.CENTER]
    )

    add_subsection_heading(doc, 'G. Visual Interaction and Storm System Verification')
    add_body(doc, [
        'Qualitative browser verification confirmed zero console/WebGL errors across all integrated subsystems. '
        'Analytical Boat slope tests against inclined planes verified pitch and roll agreement at 0.1974 rad '
        'versus exact 0.1974 rad expectations; autopilot patrols kept hull elevation bounded within [−1.732, '
        '+1.528] m at normal swells (5.2 m/s), emitting 12 Hz stern wakes without jitter (Fig. 6). In interactive '
        'heavy rain (intensity = 1.0, 2,800 particles), GPU mode maintained 60 FPS against CPU’s 50 FPS while '
        'throttling impacts to ≤ 12 per frame. Sweeping Storm Intensity smoothly transitioned wave amplitude, foam '
        'whitecaps, rain wind slant, boat wakes, and Preetham atmosphere across 0.00, 0.50, and 1.00 (Fig. 7) '
        'while preserving subsequent manual GUI overrides.',
    ])

    add_figure(doc, 'journal_fig3_gpu_ripples_boat.png', [
        ('b', 'Fig. 6. '),
        '(a) Coupled GPU 256 × 256 ripples, moving boat stern wakes, and a manual splash under calm (0.2×) swell; ',
        '(b) corresponding live RGBA32F GPU height-field debug overlay confirming expanding circular waves.',
    ])

    add_figure(doc, 'journal_fig4_storm_progression.png', [
        ('b', 'Fig. 7. '),
        'Unified Storm Intensity progression: (a) 0.00 calm clear sea with zero rain; ',
        '(b) 0.50 choppy squall with rain streaks and crest foam; (c) 1.00 full storm with dense rain and dark '
        'Preetham sky reflections.',
    ], width_in=5.55)

    # =========================================================================
    # VI. DISCUSSION
    # =========================================================================
    add_section_heading(doc, 'VI. DISCUSSION')

    add_body(doc, [
        'The quantitative benchmarks reveal clear architectural guidelines for browser-based ocean engineering. '
        'First, under 60 Hz compositor VSync, frame rate alone hides true algorithmic headroom: both 256 × 256 '
        'CPU and GPU ripple solvers report 60.1 FPS, yet WebGL 2.0 timer queries uncover a 2.07× compute advantage '
        'and 7.0× JS thread reduction on GPU even at 256 × 256. That margin widens sharply at 1024 × 1024, where '
        'CPU iteration exhausts the entire frame budget (16.68 ms) while GPU sustains 60.05 FPS in 3.52 ms.',
    ])

    add_body(doc, [
        'Second, the crossover point around 64 × 64–128 × 128 validates why lightweight mobile or embedded views '
        'benefit from keeping a CPU fallback: FBO state switching (~0.46 ms host, ~0.66 ms GPU) costs more than '
        'updating 4,096 floats in JS. Third, packing up to 16 impulses into a uniform vector array prevents '
        'quadratic source bottlenecks observed in naive per-impact passes, explaining the nearly flat +0.28 ms '
        'growth from 1 to 100 simultaneous sources.',
    ])

    add_body(doc, [
        'Compared with Lagrangian wave particles [11] and dispersion-kernel convolution [13], an Eulerian '
        'finite-difference grid incurs fixed O(N', ('sup', '2'), ') domain cost independent of active wave count, '
        'making it well suited for heavy multi-drop rainfall, while remaining constrained by domain bounds and '
        'discrete phase velocity. Results specifically reflect shared-memory integrated Intel Iris Xe graphics; '
        'dedicated desktop GPUs would shift FBO dispatch ratios slightly while preserving O(N', ('sup', '2'),
        ') scaling.',
    ])

    # =========================================================================
    # VII. LIMITATIONS AND FUTURE WORK
    # =========================================================================
    add_section_heading(doc, 'VII. LIMITATIONS AND FUTURE WORK')

    add_body(doc, [
        'Several intentional simplifications bound the physical scope of the current simulator:',
    ])
    add_bullet(doc, [
        ('b', 'Linear Height-Field Physics & Resolution-Coupled Wave Speed: '),
        'Equation (6) omits non-linear wave steepening, breaking, vorticity, and viscosity. Moreover, fixing steps '
        'at 60 Hz binds physical propagation velocity ', ('i', 'c'), ' ≈ Δ', ('i', 'x'), '/(√2 Δ', ('i', 't'),
        ') inversely to ', ('i', 'N'), ': at default 5.2 m/s boat speed vs. ~33 m/s on a 256 × 256 grid, stern '
        'wakes expand as circular arcs rather than narrow Kelvin V-wedges [11]. Sub-stepping proportional to ',
        ('i', 'N'), ' or adopting spectral dispersion kernels [13] would decouple spatial resolution from wave speed.',
    ])
    add_bullet(doc, [
        ('b', 'Flat Mean-Plane Interaction & Solver Switch Reset: '),
        'Mouse raycasts and rain collisions intersect the mean ', ('i', 'y'), ' = 0 plane rather than exact Gerstner '
        'crest elevations to avoid costly per-drop CPU sampling or GPU readbacks. Similarly, switching CPU ↔ GPU '
        'clears wave memory rather than stalling via readRenderTargetPixels().',
    ])
    add_bullet(doc, [
        ('b', 'Empirical Optical & Sky Approximations: '),
        'Subsurface scattering and micro-wave normals represent visual approximations rather than radiative transfer '
        'or seabed refraction [15], and storm skies use Three.js analytical 2D procedural clouds rather than '
        'volumetric 3D cloud ray-marching [20]. Future work includes Neumann absorbing sponge borders to damp edge '
        'reflections, coupled Kelvin wake emitters, two-way hull-to-heightfield displacement, and a blind A/B '
        'perceptual user study on wave realism.',
    ])

    # =========================================================================
    # VIII. CONCLUSION
    # =========================================================================
    add_section_heading(doc, 'VIII. CONCLUSION')

    add_body(doc, [
        'We have designed, implemented, and empirically evaluated a real-time WebGL 2.0 ocean simulation '
        'integrating four-component trochoidal Gerstner swells, Schlick Fresnel and GGX cubemap lighting, '
        'four-point vessel buoyancy and wakes, throttled rainfall impacts, unified storm control, and '
        'interchangeable CPU/GPU 2D finite-difference ripple solvers. Verification in Google Chrome confirmed '
        'single-precision numerical parity between CPU and GPU RGBA32F solvers (maxAbsDiff ≤ 4.10 × 10',
        ('sup', '−7'), '), exact CFL-bound stability behavior across damping parameters, near-flat 16-batched '
        'GPU impulse scaling up to 100 simultaneous sources (+0.28 ms), and a 4.73× solve speedup with 57.9× '
        'host CPU offload at 1024 × 1024 resolution, sustaining 60.05 FPS on integrated laptop graphics.',
    ])

    # =========================================================================
    # REFERENCES (IEEE Style, Black Links, Numbered in Order of Appearance)
    # =========================================================================
    add_section_heading(doc, 'REFERENCES')

    refs = [
        '[1] E. Darles, B. Crespin, D. Ghazanfarpour, and J.-C. Gonzato, “A survey of ocean simulation and rendering techniques in computer graphics,” Computer Graphics Forum, vol. 30, no. 1, pp. 43–60, 2011 (online 2010), doi: https://doi.org/10.1111/j.1467-8659.2010.01828.x.',
        '[2] A. Fournier and W. T. Reeves, “A simple model of ocean waves,” in Proc. 13th Annu. Conf. Comput. Graph. Interact. Tech. (SIGGRAPH ’86), 1986, pp. 75–84, doi: https://doi.org/10.1145/15922.15894.',
        '[3] M. Kass and G. Miller, “Rapid, stable fluid dynamics for computer graphics,” ACM SIGGRAPH Computer Graphics, vol. 24, no. 4, pp. 49–57, 1990, doi: https://doi.org/10.1145/97880.97884.',
        '[4] N. Chentanez and M. Müller, “Real-time simulation of large bodies of water with small scale details,” in Proc. Eurographics/ACM SIGGRAPH Symp. Comput. Animation (SCA ’10), 2010, pp. 197–206, doi: https://doi.org/10.2312/SCA/SCA10/197-206.',
        '[5] A. Iglesias, “Computer graphics for water modeling and rendering: A survey,” Future Generation Computer Systems, vol. 20, no. 8, pp. 1355–1374, 2004, doi: https://doi.org/10.1016/j.future.2004.05.026.',
        '[6] D. Hinsinger, F. Neyret, and M.-P. Cani, “Interactive animation of ocean waves,” in Proc. ACM SIGGRAPH/Eurographics Symp. Comput. Animation (SCA ’02), 2002, pp. 161–166, doi: https://doi.org/10.1145/545261.545288.',
        '[7] C.-C. Wang, C.-E. Yen, C.-L. Chen, J.-X. Wu, and P. Liu, “Ocean wave simulation in real-time using GPU,” in Proc. 2010 Int. Comput. Symp. (ICS2010), 2010, pp. 419–423, doi: https://doi.org/10.1109/COMPSYM.2010.5685474.',
        '[8] D. Fan, T. Liang, H. He, M. Guo, and M. Wang, “Large-scale oceanic dynamic field visualization based on WebGL,” IEEE Access, vol. 11, pp. 82816–82829, 2023, doi: https://doi.org/10.1109/ACCESS.2023.3301188.',
        '[9] R. Courant, K. Friedrichs, and H. Lewy, “On the partial difference equations of mathematical physics,” IBM Journal of Research and Development, vol. 11, no. 2, pp. 215–234, 1967, doi: https://doi.org/10.1147/rd.112.0215.',
        '[10] J. F. O’Brien and J. K. Hodgins, “Dynamic simulation of splashing fluids,” in Proc. Computer Animation ’95, IEEE, 1995, pp. 198–205, doi: https://doi.org/10.1109/CA.1995.393532.',
        '[11] C. Yuksel, D. H. House, and J. Keyser, “Wave particles,” ACM Transactions on Graphics (SIGGRAPH 2007), vol. 26, no. 3, Art. 99, 2007, doi: https://doi.org/10.1145/1275808.1276501.',
        '[12] N. Thürey, M. Müller-Fischer, S. Schirm, and M. Gross, “Real-time breaking waves for shallow water simulations,” in Proc. 15th Pacific Conf. Comput. Graph. Appl. (PG ’07), 2007, pp. 39–46, doi: https://doi.org/10.1109/pg.2007.33.',
        '[13] J. A. Canabal, D. Miraut, N. Thuerey, T. Kim, J. Portilla, and M. A. Otaduy, “Dispersion kernels for water wave simulation,” ACM Transactions on Graphics (SIGGRAPH Asia 2016), vol. 35, no. 6, Art. 202, pp. 1–10, 2016, doi: https://doi.org/10.1145/2980179.2982415.',
        '[14] C. Schreck, C. Hafner, and C. Wojtan, “Fundamental solutions for water wave animation,” ACM Transactions on Graphics (SIGGRAPH 2019), vol. 38, no. 4, Art. 130, pp. 1–14, 2019, doi: https://doi.org/10.1145/3306346.3323002.',
        '[15] S. Premože and M. Ashikhmin, “Rendering natural waters,” Computer Graphics Forum, vol. 20, no. 4, pp. 189–200, 2001, doi: https://doi.org/10.1111/1467-8659.00548.',
        '[16] C. Schlick, “An inexpensive BRDF model for physically-based rendering,” Computer Graphics Forum, vol. 13, no. 3, pp. 233–246, 1994, doi: https://doi.org/10.1111/1467-8659.1330233.',
        '[17] B. Walter, S. R. Marschner, H. Li, and K. E. Torrance, “Microfacet models for refraction through rough surfaces,” in Proc. Eurographics Symp. Rendering (EGSR ’07), 2007, pp. 195–206, doi: https://doi.org/10.2312/EGWR/EGSR07/195-206.',
        '[18] E. Bruneton, F. Neyret, and N. Holzschuch, “Real-time realistic ocean lighting using seamless transitions from geometry to BRDF,” Computer Graphics Forum, vol. 29, no. 2, pp. 487–496, 2010, doi: https://doi.org/10.1111/j.1467-8659.2009.01618.x.',
        '[19] J. Dupuy and E. Bruneton, “Real-time animation and rendering of ocean whitecaps,” in SIGGRAPH Asia 2012 Technical Briefs, Art. 15, pp. 1–3, 2012, doi: https://doi.org/10.1145/2407746.2407761.',
        '[20] A. J. Preetham, P. Shirley, and B. Smits, “A practical analytic model for daylight,” in Proc. 26th Annu. Conf. Comput. Graph. Interact. Tech. (SIGGRAPH ’99), 1999, pp. 91–100, doi: https://doi.org/10.1145/311535.311545.',
    ]

    for ref_text in refs:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        pf = p.paragraph_format
        pf.left_indent = Inches(0.30)
        pf.first_line_indent = Inches(-0.30)
        pf.space_before = Pt(0)
        pf.space_after = Pt(1.0)
        pf.line_spacing = 1.02
        r = p.add_run(ref_text)
        set_run_font(r, size_pt=9)

    doc.save(str(DOCX_PATH))
    print('Saved DOCX:', DOCX_PATH)

    # Export PDF directly via Microsoft Word COM so PDF reproduces DOCX identically
    word = win32com.client.Dispatch('Word.Application')
    word.Visible = False
    word.DisplayAlerts = 0
    try:
        wdoc = word.Documents.Open(str(DOCX_PATH))
        wdoc.ExportAsFixedFormat(
            OutputFileName=str(PDF_PATH),
            ExportFormat=17,  # wdExportFormatPDF
            OpenAfterExport=False,
            OptimizeFor=0,    # wdExportOptimizeForPrint
        )
        wdoc.Close(False)
    finally:
        word.Quit()
    print('Saved PDF:', PDF_PATH)


if __name__ == '__main__':
    build_document()
