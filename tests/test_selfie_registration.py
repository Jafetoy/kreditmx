import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


class SelfieRegistrationFormTest(unittest.TestCase):
    def setUp(self):
        self.registro_html = (ROOT / "templates" / "registro.html").read_text(
            encoding="utf-8"
        )
        self.registro_js = (ROOT / "js" / "registro.js").read_text(encoding="utf-8")

    def test_registration_offers_camera_and_gallery_for_all_images(self):
        html = self.registro_html

        self.assertIn("<strong>Selfie</strong>", html)
        self.assertNotIn("<strong>Comprobante de domicilio</strong>", html)

        for input_id, input_name, capture in (
            ("fotoFrente", "foto_frente", "environment"),
            ("fotoReverso", "foto_reverso", "environment"),
            ("comprobanteDomicilio", "comprobante_domicilio", "user"),
        ):
            input_line = next(
                line for line in html.splitlines() if f'id="{input_id}"' in line
            )
            self.assertIn(f'name="{input_name}"', input_line)
            self.assertIn('accept="image/jpeg,image/png,image/webp"', input_line)
            self.assertIn(
                f'data-file-input="{input_id}" data-capture="{capture}"', html
            )
            self.assertIn(f'data-file-input="{input_id}" aria-label=', html)
            self.assertNotIn("capture=", input_line)
            self.assertNotIn("pdf", input_line.lower())

        self.assertEqual(html.count(">Elegir de galería</button>"), 3)

    def test_camera_and_gallery_buttons_select_the_expected_file_input_mode(self):
        self.assertIn('input.setAttribute("capture", boton.dataset.capture)', self.registro_js)
        self.assertIn('input.removeAttribute("capture")', self.registro_js)
        self.assertIn("input.click()", self.registro_js)

    def test_admin_client_page_embeds_selfie_image(self):
        cliente_html = (ROOT / "templates" / "cliente.html").read_text(
            encoding="utf-8"
        )

        self.assertIn(
            '<img class="documento-imagen" src="{{ cliente.comprobante_domicilio_url }}" alt="Selfie del cliente">',
            cliente_html,
        )
        self.assertNotIn("Ver selfie", cliente_html)

    def test_registration_copy_no_longer_prompts_for_address_proof(self):
        self.assertNotIn("PDF", self.registro_html)
        self.assertNotIn("Como aparece en tu comprobante", self.registro_html)

    def test_preview_only_accepts_images(self):
        self.assertIn("Selecciona una imagen válida.", self.registro_js)
        self.assertNotIn("Selecciona una imagen o PDF válido.", self.registro_js)
        self.assertIn("URL.createObjectURL(archivo)", self.registro_js)
        self.assertIn("URL.revokeObjectURL(urlAnterior)", self.registro_js)
        self.assertNotIn("readAsDataURL", self.registro_js)

    def test_no_visible_ui_still_says_proof_of_address(self):
        ui_files = sorted((ROOT / "templates").glob("*.html")) + sorted(
            (ROOT / "js").glob("*.js")
        )
        for path in ui_files:
            with self.subTest(path=path.relative_to(ROOT)):
                text = path.read_text(encoding="utf-8").lower()
                self.assertNotIn("comprobante de domicilio", text)
                self.assertNotIn("comprobante domicilio", text)


if __name__ == "__main__":
    unittest.main()
