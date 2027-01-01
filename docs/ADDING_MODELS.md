# Add a model

Any StyleGAN2 or StyleGAN2-ADA `.pkl` works. Only use files you trust: opening a `.pkl` can run code.

## For yourself

1. Make a folder named after the model, in the models folder:

   | Running | Models folder |
   |---|---|
   | The installed app | `~/Library/Application Support/art.turrrbo.app/models/` |
   | From source | `backend/models/` |

2. Put the `.pkl` in it, next to a file called `model_card.json`:

   ```json
   {
     "id": "my_model",
     "name": "My Model",
     "description": "What it draws.",
     "resolution": 512,
     "category": "art",
     "provenance": "Trained by me",
     "checkpoint_file": "my_model.pkl",
     "recommended_psi": 0.7,
     "tags": []
   }
   ```

3. Quit the app and open it again.

`id` has to match the folder name. `checkpoint_file` is only the file name, not a path. `resolution` has to match the model. All nine fields are required.

## For everyone

To let every user download it inside the app, add an entry to `CATALOG` in `backend/stylegan_engine/model_catalog.py`, with the address the file comes from. Check that its license lets you share it.

The app shows a question mark for a model without a portrait. To give it one, save a small square picture it made as `src/assets/gui/channels/<id>.jpg`.

Then run `npm run check`.
