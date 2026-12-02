import hashlib
import unittest
from source_footprint import audit, GENERATION


class FootprintTests(unittest.TestCase):
    def setUp(self):
        self.data = b'alpha\nbeta\n'
        entry = dict(path='../../modules/a.js', id='a', bytes=len(self.data), sha256=hashlib.sha256(self.data).hexdigest())
        self.manifest = dict(generation=GENERATION, cartridges=[entry], cartridge_order=['a'], runtime_dependency_pins=[dict(entry, path='atlas/modules/a.js')])

    def read(self, path):
        if path != 'atlas/modules/a.js':
            raise FileNotFoundError(path)
        return self.data

    def test_unique_path(self):
        result = audit(self.manifest, self.read)
        self.assertEqual(result['unique_bytes'], len(self.data))
        self.assertEqual(result['unique_byte_lines'], 2)
        self.assertEqual(result['unique_paths'], 1)
        self.assertEqual(sum(result['group_bytes'].values()), 2*len(self.data))

    def test_hash_mismatch(self):
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            audit(self.manifest, lambda p: b'x'*len(self.data))

    def test_length_mismatch(self):
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            audit(self.manifest, lambda p: self.data+b'x')

    def test_missing(self):
        with self.assertRaises(FileNotFoundError):
            audit(self.manifest, lambda p: self.read('missing'))

    def test_order(self):
        self.manifest['cartridge_order'] = ['a', 'a']
        with self.assertRaisesRegex(ValueError, 'order'):
            audit(self.manifest, self.read)

    def test_generation(self):
        self.manifest['generation'] = 'other'
        with self.assertRaisesRegex(ValueError, 'generation'):
            audit(self.manifest, self.read)

    def test_path_escape(self):
        self.manifest['cartridges'][0]['path'] = '../../../../../outside'
        with self.assertRaisesRegex(ValueError, 'unsafe'):
            audit(self.manifest, self.read)

    def test_conflicting_duplicate(self):
        self.manifest['runtime_dependency_pins'][0]['bytes'] += 1
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            audit(self.manifest, self.read)


if __name__ == '__main__':
    unittest.main()
