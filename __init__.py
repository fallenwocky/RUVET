"""RUVET. as a ComfyUI custom node.

ComfyUI loads this file when the repository is cloned (or installed with ComfyUI Manager) into custom_nodes/.
The rest of the repository (the web app, the artifact, the command line) is not touched by ComfyUI; the node uses
only ruvet_comfy/ and the Danbooru tag list in docs/data/. See README.md, "In ComfyUI".
"""
from .ruvet_comfy.nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS

__all__ = ['NODE_CLASS_MAPPINGS', 'NODE_DISPLAY_NAME_MAPPINGS']
